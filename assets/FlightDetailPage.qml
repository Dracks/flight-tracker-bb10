import bb.cascades 1.3
import "components"
import "components/flightlogic.js" as FlightLogic

Page {
    id: detailPage

    property variant flightInfo: ({})
    property bool loading: false
    property bool pendingRepeat: false
    property string updatedLabel: FlightLogic.updatedText(flightInfo)
    property bool hasUpdatedTimestamp: FlightLogic.hasUpdatedTimestamp(flightInfo)

    titleBar: TitleBar {
        title: "Flight details"
    }

    content: ScrollView {
        Container {
            leftPadding: ui.du(4)
            rightPadding: ui.du(4)
            topPadding: ui.du(3)
            bottomPadding: ui.du(4)

            Container {
                horizontalAlignment: HorizontalAlignment.Fill
                bottomMargin: ui.du(2)
                layout: DockLayout {}

                Label {
                    text: "Flight " + detailPage.field("flight_iata")
                    textStyle.fontSize: FontSize.XLarge
                    horizontalAlignment: HorizontalAlignment.Left
                    verticalAlignment: VerticalAlignment.Center
                }
                Label {
                    text: detailPage.field("status")
                    textStyle.fontSize: FontSize.Large
                    textStyle.color: detailPage.statusColor()
                    horizontalAlignment: HorizontalAlignment.Right
                    verticalAlignment: VerticalAlignment.Center
                }
            }

            Label {
                id: errorLabel
                visible: false
                multiline: true
                textStyle.color: Color.create("#c0392b")
            }

            ActivityIndicator {
                horizontalAlignment: HorizontalAlignment.Center
                visible: detailPage.loading
                running: detailPage.loading
            }

            FlightTime {
                flightInfo: detailPage.flightInfo
                prefix: "dep"
                sectionTitle: "Departure"
            }
            Divider {
                topMargin: ui.du(2)
                bottomMargin: ui.du(2)
            }
            FlightTime {
                flightInfo: detailPage.flightInfo
                prefix: "arr"
                sectionTitle: "Arrival"
            }
            Divider {
                visible: !!(detailPage.flightInfo && detailPage.flightInfo.aircraft_icao)
                topMargin: ui.du(2)
                bottomMargin: ui.du(2)
            }
            AircraftInfo {
                flightInfo: detailPage.flightInfo
            }
            Label {
                horizontalAlignment: HorizontalAlignment.Fill
                textStyle.textAlign: TextAlign.Center
                textStyle.fontSize: FontSize.Small
                textStyle.color: Color.create("#7f8c8d")
                topMargin: ui.du(3)
                visible: detailPage.updatedLabel !== "" && detailPage.hasUpdatedTimestamp
                text: "Updated on: " + detailPage.updatedLabel
            }
        }
    }

    function field(name) {
        var value = flightInfo ? flightInfo[name] : undefined;
        return FlightLogic.safeText(value, "unknown");
    }

    function statusColor() {
        var name = FlightLogic.statusColor(detailPage.flightInfo ? detailPage.flightInfo.status : undefined);
        if (name === "blue") {
            return Color.create("#2980b9");
        }
        if (name === "yellow") {
            return Color.create("#f1c40f");
        }
        if (name === "green") {
            return Color.create("#27ae60");
        }
        return Color.create("#7f8c8d");
    }

    function doRepeat() {
        var number = flightInfo ? flightInfo.flight_iata : "";
        if (!number) {
            return;
        }
        errorLabel.visible = false;
        pendingRepeat = true;
        loading = true;
        flightService.searchFlight(number);
    }

    function onSearchStarted() {
        if (pendingRepeat) {
            loading = true;
        }
    }

    function onSearchFailed(message) {
        if (!pendingRepeat) {
            return;
        }
        pendingRepeat = false;
        loading = false;
        // Sanitize: never leak raw HTTP/transport error strings; inline label only.
        errorLabel.text = FlightLogic.errorText(message);
        errorLabel.visible = true;
    }

    function onFlightReady(flight) {
        if (!pendingRepeat) {
            return;
        }
        pendingRepeat = false;
        loading = false;
        flightInfo = flight;
    }

    function openSettings() {
        var settings = settingsDef.createObject();
        settings.openedFromTutorial = false;
        navigationPane.push(settings);
    }

    onCreationCompleted: {
        flightService.searchStarted.connect(onSearchStarted);
        flightService.searchFailed.connect(onSearchFailed);
        flightService.flightReady.connect(onFlightReady);
    }

    function cleanup() {
        // Never leave an in-flight repeat or a stuck loading state behind
        // when navigating away or popping this page. main.qml calls this
        // before destroying a page because the BB10 Cascades QML engine
        // rejects Component.onDestruction ("Non-existent attached object").
        flightService.cancelSearch();
        pendingRepeat = false;
        loading = false;
    }

    actions: [
        ActionItem {
            title: "Repeat search"
            imageSource: "asset:///icons/ic_repeat.png"
            ActionBar.placement: ActionBarPlacement.OnBar
            shortcuts: [ Shortcut { key: "r" } ]
            onTriggered: detailPage.doRepeat()
        },
        ActionItem {
            title: "Back"
            imageSource: "asset:///icons/ic_back.png"
            shortcuts: [ Shortcut { key: "b" } ]
            onTriggered: navigationPane.pop()
        },
        ActionItem {
            title: "Settings"
            imageSource: "asset:///icons/ic_settings.png"
            shortcuts: [ Shortcut { key: "s" } ]
            onTriggered: detailPage.openSettings()
        }
    ]

    attachedObjects: [
        ComponentDefinition {
            id: settingsDef
            source: "SettingsPage.qml"
        }
    ]
}
