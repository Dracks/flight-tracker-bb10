#include "recentstore.h"

#include <QtCore/QByteArray>
#include <QtCore/QDateTime>
#include <QtCore/QDebug>
#include <QtCore/QDir>
#include <QtCore/QFile>
#include <QtCore/QFileInfo>
#include <QtCore/QSettings>
#include <QtCore/QVariantMap>

#include <sqlite3.h>

namespace {
const char *const LIMIT_SETTINGS_KEY = "recents/limit";
const int DEFAULT_RECENT_LIMIT = 10;
const int MIN_RECENT_LIMIT = 0;
const int MAX_RECENT_LIMIT = 50;

const char *const CREATE_SQL =
    "CREATE TABLE IF NOT EXISTS recent_flights ("
    "flight_iata TEXT PRIMARY KEY, "
    "last_searched INTEGER NOT NULL, "
    "search_count INTEGER NOT NULL DEFAULT 1"
    ")";

const char *const SELECT_SQL =
    "SELECT flight_iata, last_searched, search_count FROM recent_flights "
    "ORDER BY last_searched DESC LIMIT ?";

const char *const TOUCH_SQL =
    "UPDATE recent_flights SET last_searched = ?, search_count = search_count + 1 "
    "WHERE flight_iata = ?";

const char *const INSERT_SQL =
    "INSERT INTO recent_flights (flight_iata, last_searched, search_count) "
    "VALUES (?, ?, 1)";

const char *const PRUNE_SQL =
    "DELETE FROM recent_flights WHERE flight_iata NOT IN ("
    "SELECT flight_iata FROM recent_flights "
    "ORDER BY last_searched DESC LIMIT ?)";

const char *const CLEAR_SQL = "DELETE FROM recent_flights";

QString databasePath()
{
    // QSettings places its file in <appdata>/data/Settings/org.dracks. Keep the
    // database in <appdata>/data instead: that is the application's writable
    // data directory. In development installs the app runs as the developer
    // user in the app's group; it can create files in <appdata>/data (mode
    // 2770) but not in the Settings subdirectory (mode 2755), where creating a
    // database beside the .conf fails with SQLITE_CANTOPEN.
    QSettings settings("org.dracks", "FlightTracker");
    QDir dir = QFileInfo(settings.fileName()).absoluteDir();
    if (!dir.cdUp() || !dir.cdUp()) {
        // Unexpected layout: fall back to the settings directory.
        dir = QFileInfo(settings.fileName()).absoluteDir();
    }
    dir.mkpath(".");
    return dir.filePath("recent_flights.db");
}
}

RecentStore::RecentStore(QObject *parent)
    : QObject(parent)
    , m_db(0)
    , m_path(databasePath())
    , m_settings("org.dracks", "FlightTracker")
    , m_recentLimit(qBound(MIN_RECENT_LIMIT,
                           m_settings.value(LIMIT_SETTINGS_KEY, DEFAULT_RECENT_LIMIT).toInt(),
                           MAX_RECENT_LIMIT))
{
    const QByteArray path = QFile::encodeName(m_path);
    if (sqlite3_open_v2(path.constData(), &m_db,
                        SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE, 0) != SQLITE_OK) {
        qWarning() << "RecentStore: cannot open" << m_path
                   << (m_db ? sqlite3_errmsg(m_db) : "unknown error");
        if (m_db) {
            sqlite3_close(m_db);
            m_db = 0;
        }
        return;
    }

    sqlite3_busy_timeout(m_db, 2000);
    if (!exec(CREATE_SQL)) {
        sqlite3_close(m_db);
        m_db = 0;
    }
}

RecentStore::~RecentStore()
{
    if (m_db) {
        sqlite3_close(m_db);
    }
}

QVariantList RecentStore::recents() const
{
    QVariantList rows;
    if (!m_db) {
        return rows;
    }

    sqlite3_stmt *stmt = 0;
    if (sqlite3_prepare_v2(m_db, SELECT_SQL, -1, &stmt, 0) != SQLITE_OK) {
        qWarning() << "RecentStore: cannot read recents:" << sqlite3_errmsg(m_db);
        return rows;
    }
    if (sqlite3_bind_int(stmt, 1, m_recentLimit) != SQLITE_OK) {
        qWarning() << "RecentStore: cannot bind recents limit:" << sqlite3_errmsg(m_db);
        sqlite3_finalize(stmt);
        return rows;
    }

    while (sqlite3_step(stmt) == SQLITE_ROW) {
        QVariantMap row;
        row.insert("flight_iata",
                   QString::fromUtf8(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 0))));
        row.insert("last_searched", static_cast<qlonglong>(sqlite3_column_int64(stmt, 1)));
        row.insert("search_count", sqlite3_column_int(stmt, 2));
        rows.append(row);
    }

    sqlite3_finalize(stmt);
    return rows;
}

int RecentStore::recentLimit() const
{
    return m_recentLimit;
}

void RecentStore::setRecentLimit(int limit)
{
    const int bounded = qBound(MIN_RECENT_LIMIT, limit, MAX_RECENT_LIMIT);
    if (bounded == m_recentLimit) {
        return;
    }
    m_recentLimit = bounded;
    m_settings.setValue(LIMIT_SETTINGS_KEY, bounded);
    m_settings.sync();
    prune();
    emit recentLimitChanged();
    emit recentsChanged();
}

void RecentStore::record(const QString &flightIata)
{
    if (!m_db) {
        return;
    }

    const QString normalized = flightIata.trimmed().toUpper();
    if (normalized.isEmpty()) {
        return;
    }

    const QByteArray key = normalized.toUtf8();
    const qint64 now = QDateTime::currentMSecsSinceEpoch();

    sqlite3_stmt *stmt = 0;
    if (sqlite3_prepare_v2(m_db, TOUCH_SQL, -1, &stmt, 0) != SQLITE_OK) {
        qWarning() << "RecentStore: cannot prepare update:" << sqlite3_errmsg(m_db);
        return;
    }
    sqlite3_bind_int64(stmt, 1, now);
    sqlite3_bind_text(stmt, 2, key.constData(), key.size(), SQLITE_TRANSIENT);
    const int touchResult = sqlite3_step(stmt);
    sqlite3_finalize(stmt);

    if (touchResult != SQLITE_DONE) {
        qWarning() << "RecentStore: cannot update:" << sqlite3_errmsg(m_db);
        return;
    }

    if (sqlite3_changes(m_db) == 0) {
        if (sqlite3_prepare_v2(m_db, INSERT_SQL, -1, &stmt, 0) != SQLITE_OK) {
            qWarning() << "RecentStore: cannot prepare insert:" << sqlite3_errmsg(m_db);
            return;
        }
        sqlite3_bind_text(stmt, 1, key.constData(), key.size(), SQLITE_TRANSIENT);
        sqlite3_bind_int64(stmt, 2, now);
        const int insertResult = sqlite3_step(stmt);
        sqlite3_finalize(stmt);
        if (insertResult != SQLITE_DONE) {
            qWarning() << "RecentStore: cannot insert:" << sqlite3_errmsg(m_db);
            return;
        }
    }

    prune();
    emit recentsChanged();
}

void RecentStore::clear()
{
    if (!m_db) {
        return;
    }
    if (exec(CLEAR_SQL)) {
        emit recentsChanged();
    }
}

bool RecentStore::exec(const char *sql)
{
    if (!m_db) {
        return false;
    }

    char *error = 0;
    if (sqlite3_exec(m_db, sql, 0, 0, &error) != SQLITE_OK) {
        qWarning() << "RecentStore: query failed:" << (error ? error : sqlite3_errmsg(m_db));
        if (error) {
            sqlite3_free(error);
        }
        return false;
    }
    return true;
}

void RecentStore::prune()
{
    if (!m_db) {
        return;
    }

    sqlite3_stmt *stmt = 0;
    if (sqlite3_prepare_v2(m_db, PRUNE_SQL, -1, &stmt, 0) != SQLITE_OK) {
        qWarning() << "RecentStore: cannot prepare prune:" << sqlite3_errmsg(m_db);
        return;
    }
    if (sqlite3_bind_int(stmt, 1, m_recentLimit) != SQLITE_OK) {
        qWarning() << "RecentStore: cannot bind prune limit:" << sqlite3_errmsg(m_db);
        sqlite3_finalize(stmt);
        return;
    }
    if (sqlite3_step(stmt) != SQLITE_DONE) {
        qWarning() << "RecentStore: cannot prune:" << sqlite3_errmsg(m_db);
    }
    sqlite3_finalize(stmt);
}
