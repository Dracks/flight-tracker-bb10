import bb.cascades 1.3
import "components/flightlogic.js" as FlightLogic

Page {
    id: detailPage

    property variant flightInfo: ({})
    property bool loading: false

    titleBar: TitleBar {
        title: "Flight " + detailPage.field("flight_iata")
    }

    content: ScrollView {
        Container {
            leftPadding: ui.du(4)
            rightPadding: ui.du(4)
            topPadding: ui.du(4)

            Container {
                layout: StackLayout {
                    orientation: LayoutOrientation.LeftToRight
                }

                Label {
                    text: "Flight " + detailPage.field("flight_iata")
                    textStyle.fontSize: FontSize.XLarge
                    verticalAlignment: VerticalAlignment.Center
                }
                Container {
                    preferredWidth: ui.du(2)
                    preferredHeight: ui.du(2)
                    verticalAlignment: VerticalAlignment.Center
                    background: detailPage.statusColor()
                }
            }

            Label {
                text: "Status: " + detailPage.field("status")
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
            FlightTime {
                flightInfo: detailPage.flightInfo
                prefix: "arr"
                sectionTitle: "Arrival"
            }
            AircraftInfo {
                flightInfo: detailPage.flightInfo
            }
            Label {
                text: "Updated on: " + FlightLogic.updatedText(detailPage.flightInfo)
            }
        }
    }

    function field(name) {
        var value = flightInfo ? flightInfo[name] : undefined;
        if (value === undefined || value === null || value === "") {
            return "unknown";
        }
        return value;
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
        errorLabel.visible = false;
        flightService.searchFlight(detailPage.flightInfo ? detailPage.flightInfo.flight_iata : "");
    }

    function onSearchStarted() {
        loading = true;
    }

    function onSearchFailed(message) {
        loading = false;
        errorLabel.text = message;
        errorLabel.visible = true;
    }

    function onFlightReady(flight) {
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

    actions: [
        ActionItem {
            title: "Repeat search"
            ActionBar.placement: ActionBarPlacement.OnBar
            shortcuts: [ Shortcut { key: "r" } ]
            onTriggered: detailPage.doRepeat()
        },
        ActionItem {
            title: "Back"
            shortcuts: [ Shortcut { key: "b" } ]
            onTriggered: navigationPane.pop()
        },
        ActionItem {
            title: "Settings"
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
