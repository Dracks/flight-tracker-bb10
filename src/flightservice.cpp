#include "flightservice.h"
#include "recentstore.h"

#include <QtCore/QByteArray>
#include <QtCore/QUrl>
#include <QtCore/QVariantMap>
#include <QtNetwork/QNetworkRequest>

#include <bb/data/JsonDataAccess>

using namespace bb::data;

namespace {
const char *const SETTINGS_KEY = "airlabs/apiKey";
const int REQUEST_TIMEOUT_MS = 15000;

QString airlabsErrorMessage(const QVariantMap &root)
{
    if (!root.contains("error")) {
        return QString();
    }
    const QVariant error = root.value("error");
    QString message;
    if (error.type() == QVariant::Map) {
        message = error.toMap().value("message").toString();
    } else {
        message = error.toString();
    }
    return message.trimmed();
}
}

FlightService::FlightService(RecentStore *recentStore, QObject *parent)
    : QObject(parent)
    , m_settings("org.dracks", "FlightTracker")
    , m_reply(0)
    , m_apiKey(m_settings.value(SETTINGS_KEY, QString()).toString().trimmed().toLower())
    , m_recentStore(recentStore)
    , m_pendingFlightNr()
{
    m_timeout.setSingleShot(true);
    m_timeout.setInterval(REQUEST_TIMEOUT_MS);
    connect(&m_timeout, SIGNAL(timeout()), this, SLOT(onTimeout()));
}

QString FlightService::apiKey() const
{
    return m_apiKey;
}

void FlightService::setApiKey(const QString &key)
{
    // BlackBerry capitalises the first character typed into a TextField, but
    // Airlabs keys are lower case. Normalise before comparing and saving.
    const QString normalized = key.trimmed().toLower();
    if (normalized == m_apiKey) {
        return;
    }
    m_apiKey = normalized;
    m_settings.setValue(SETTINGS_KEY, normalized);
    m_settings.sync();
    emit apiKeyChanged();
}

void FlightService::searchFlight(QString flightNr)
{
    flightNr = flightNr.trimmed();

    discardReply();

    if (flightNr.isEmpty()) {
        return;
    }
    if (m_apiKey.isEmpty()) {
        fail("Set your Airlabs API key in Settings");
        return;
    }

    m_pendingFlightNr = flightNr.toUpper();

    emit searchStarted();

    QUrl url("https://airlabs.co/api/v9/flight");
    url.addQueryItem("api_key", m_apiKey);
    url.addQueryItem("flight_iata", flightNr);

    QNetworkRequest request(url);
    request.setRawHeader("Accept", "application/json");

    m_reply = m_network.get(request);
    connect(m_reply, SIGNAL(finished()), this, SLOT(onReplyFinished()));
    m_timeout.start();
}

void FlightService::onTimeout()
{
    QNetworkReply *reply = m_reply;
    if (!reply) {
        return;
    }
    m_reply = 0;
    reply->disconnect(this);
    reply->abort();
    reply->deleteLater();
    emit searchFailed("Request timed out");
}

void FlightService::onReplyFinished()
{
    m_timeout.stop();

    QNetworkReply *reply = qobject_cast<QNetworkReply *>(sender());
    if (!reply) {
        return;
    }
    if (reply != m_reply) {
        reply->deleteLater();
        return;
    }
    m_reply = 0;

    if (reply->error() != QNetworkReply::NoError) {
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        const QByteArray body = reply->readAll();
        reply->deleteLater();

        JsonDataAccess json;
        const QVariant root = json.loadFromBuffer(body);
        if (!json.hasError()) {
            const QString apiMessage = airlabsErrorMessage(root.toMap());
            if (!apiMessage.isEmpty()) {
                fail(apiMessage);
                return;
            }
        }
        if (status > 0) {
            fail(QString("Airlabs request failed (HTTP %1)").arg(status));
        } else {
            fail("Network error while contacting Airlabs");
        }
        return;
    }

    const QByteArray body = reply->readAll();
    reply->deleteLater();
    JsonDataAccess json;
    const QVariant root = json.loadFromBuffer(body);
    if (json.hasError()) {
        fail("Invalid response from Airlabs");
        return;
    }

    const QVariantMap map = root.toMap();
    if (map.isEmpty()) {
        fail("Invalid response from Airlabs");
        return;
    }

    if (map.contains("error")) {
        QString message = airlabsErrorMessage(map);
        if (message.isEmpty()) {
            message = "Airlabs returned an error";
        }
        fail(message);
        return;
    }

    const QVariantMap response = map.value("response").toMap();
    if (response.isEmpty()) {
        fail("No flight found");
        return;
    }

    // Only a resolved flight reaches this point, so failed or mistyped
    // searches never pollute the recents list.
    QString recorded = response.value("flight_iata").toString().trimmed();
    if (recorded.isEmpty()) {
        recorded = m_pendingFlightNr;
    }
    if (m_recentStore) {
        m_recentStore->record(recorded);
    }

    emit flightReady(QVariant(response));
}

void FlightService::cancelSearch()
{
    discardReply();
}

void FlightService::fail(const QString &message)
{
    emit searchFailed(message);
}

void FlightService::discardReply()
{
    if (!m_reply) {
        return;
    }
    m_timeout.stop();
    QNetworkReply *reply = m_reply;
    m_reply = 0;
    reply->disconnect(this);
    reply->abort();
    reply->deleteLater();
}
