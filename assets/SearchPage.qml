import bb.cascades 1.3

Page {
    id: searchPage

    property bool loading: false

    titleBar: TitleBar {
        title: "Search flight"
    }

    content: ScrollView {
        Container {
            leftPadding: ui.du(4)
            rightPadding: ui.du(4)
            topPadding: ui.du(4)

            TextField {
                id: flightNr
                hintText: "Flight number"
                input {
                    submitKey: SubmitKey.Search
                    onSubmitted: searchPage.doSearch()
                }
                onTextChanging: errorLabel.visible = false
            }

            Button {
                text: "Search"
                enabled: !searchPage.loading
                horizontalAlignment: HorizontalAlignment.Fill
                onClicked: searchPage.doSearch()
            }

            ActivityIndicator {
                horizontalAlignment: HorizontalAlignment.Center
                visible: searchPage.loading
                running: searchPage.loading
            }

            Label {
                id: errorLabel
                visible: false
                multiline: true
                textStyle.color: Color.create("#c0392b")
            }
        }
    }

    function doSearch() {
        errorLabel.visible = false;
        flightService.searchFlight(flightNr.text);
    }

    function onSearchStarted() {
        if (navigationPane.top() === searchPage) {
            loading = true;
        }
    }

    function onSearchFailed(message) {
        if (navigationPane.top() !== searchPage) {
            return;
        }
        loading = false;
        errorLabel.text = message;
        errorLabel.visible = true;
    }

    function onFlightReady(flight) {
        if (navigationPane.top() !== searchPage) {
            return;
        }
        loading = false;
        var detail = detailDef.createObject();
        detail.flightInfo = flight;
        navigationPane.push(detail);
    }

    function onTopChanged(page) {
        if (page === searchPage) {
            flightNr.requestFocus();
        }
    }

    onCreationCompleted: {
        flightService.searchStarted.connect(onSearchStarted);
        flightService.searchFailed.connect(onSearchFailed);
        flightService.flightReady.connect(onFlightReady);
        navigationPane.topChanged.connect(onTopChanged);
        flightNr.requestFocus();
    }

    actions: [
        ActionItem {
            title: "Settings"
            ActionBar.placement: ActionBarPlacement.OnBar
            shortcuts: [ Shortcut { key: "s" } ]
            onTriggered: {
                var settings = settingsDef.createObject();
                settings.openedFromTutorial = false;
                navigationPane.push(settings);
            }
        },
        ActionItem {
            title: "Focus search"
            shortcuts: [ Shortcut { key: "f" } ]
            onTriggered: flightNr.requestFocus()
        }
    ]

    attachedObjects: [
        ComponentDefinition {
            id: detailDef
            source: "FlightDetailPage.qml"
        },
        ComponentDefinition {
            id: settingsDef
            source: "SettingsPage.qml"
        }
    ]
}
