#ifndef FLIGHTSERVICE_H
#define FLIGHTSERVICE_H

#include <QtCore/QObject>
#include <QtCore/QSettings>
#include <QtCore/QString>
#include <QtCore/QTimer>
#include <QtCore/QVariant>
#include <QtNetwork/QNetworkAccessManager>
#include <QtNetwork/QNetworkReply>

class RecentStore;

class FlightService : public QObject
{
    Q_OBJECT
    Q_PROPERTY(QString apiKey READ apiKey WRITE setApiKey NOTIFY apiKeyChanged)

public:
    explicit FlightService(RecentStore *recentStore, QObject *parent = 0);

    QString apiKey() const;
    void setApiKey(const QString &key);
    Q_INVOKABLE void searchFlight(QString flightNr);
    Q_INVOKABLE void cancelSearch();

signals:
    void apiKeyChanged();
    void searchStarted();
    void flightReady(QVariant flight);
    void searchFailed(QString message);

private slots:
    void onReplyFinished();
    void onTimeout();

private:
    void fail(const QString &message);
    void discardReply();

    QSettings m_settings;
    QNetworkAccessManager m_network;
    QTimer m_timeout;
    QNetworkReply *m_reply;
    QString m_apiKey;
    RecentStore *m_recentStore;
    QString m_pendingFlightNr;
};

#endif
