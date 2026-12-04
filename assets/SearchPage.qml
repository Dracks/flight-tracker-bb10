import bb.cascades 1.3

Page {
    id: searchPage

    property bool loading: false
    property bool pendingSearch: false
    property variant appScene: Application.scene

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

    onAppSceneChanged: {
        if (appScene && navigationPane.top === searchPage) {
            flightNr.requestFocus();
        }
    }

    function doSearch() {
        var number = flightNr.text ? flightNr.text.replace(/^\s+|\s+$/g, "") : "";
        if (number === "") {
            return;
        }
        errorLabel.visible = false;
        pendingSearch = true;
        flightService.searchFlight(number);
    }

    function onSearchStarted() {
        if (pendingSearch) {
            loading = true;
        }
    }

    function onSearchFailed(message) {
        if (!pendingSearch) {
            return;
        }
        pendingSearch = false;
        loading = false;
        if (navigationPane.top !== searchPage) {
            return;
        }
        errorLabel.text = message;
        errorLabel.visible = true;
    }

    function onFlightReady(flight) {
        if (!pendingSearch) {
            return;
        }
        pendingSearch = false;
        loading = false;
        if (navigationPane.top !== searchPage) {
            return;
        }
        var detail = detailDef.createObject();
        detail.flightInfo = flight;
        navigationPane.push(detail);
    }

    function focusField() {
        flightNr.requestFocus();
    }

    function openSettings() {
        if (pendingSearch) {
            flightService.cancelSearch();
            pendingSearch = false;
            loading = false;
        }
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
            title: "Settings"
            ActionBar.placement: ActionBarPlacement.OnBar
            shortcuts: [ Shortcut { key: "s" } ]
            onTriggered: searchPage.openSettings()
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
