#include <bb/cascades/AbstractPane>
#include <bb/cascades/Application>
#include <bb/cascades/QmlDocument>

#include "flightservice.h"
#include "recentstore.h"

using namespace bb::cascades;

Q_DECL_EXPORT int main(int argc, char **argv)
{
    Application app(argc, argv);
    RecentStore recentStore(&app);
    FlightService flightService(&recentStore, &app);

    QmlDocument *document = QmlDocument::create("asset:///main.qml").parent(&app);
    if (document->hasErrors()) {
        return 1;
    }
    document->documentContext()->setContextProperty("flightService", &flightService);
    document->documentContext()->setContextProperty("recentStore", &recentStore);

    AbstractPane *root = document->createRootObject<AbstractPane>();
    if (!root) {
        return 1;
    }
    app.setScene(root);
    return Application::exec();
}
