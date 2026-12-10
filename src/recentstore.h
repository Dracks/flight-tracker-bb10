#ifndef RECENTSTORE_H
#define RECENTSTORE_H

#include <QtCore/QObject>
#include <QtCore/QSettings>
#include <QtCore/QString>
#include <QtCore/QVariantList>

struct sqlite3;

// SQLite-backed list of recently searched flights. The table is capped at a
// configurable number of rows and shaped so later columns (route description,
// favourite flag, ...) can be added with an ALTER TABLE instead of a rewrite.
class RecentStore : public QObject
{
    Q_OBJECT
    Q_PROPERTY(QVariantList recents READ recents NOTIFY recentsChanged)
    Q_PROPERTY(int recentLimit READ recentLimit WRITE setRecentLimit NOTIFY recentLimitChanged)

public:
    explicit RecentStore(QObject *parent = 0);
    ~RecentStore();

    QVariantList recents() const;
    int recentLimit() const;
    void setRecentLimit(int limit);
    Q_INVOKABLE void record(const QString &flightIata);
    Q_INVOKABLE void clear();

signals:
    void recentsChanged();
    void recentLimitChanged();

private:
    bool exec(const char *sql);
    void prune();

    sqlite3 *m_db;
    QString m_path;
    QSettings m_settings;
    int m_recentLimit;
};

#endif
