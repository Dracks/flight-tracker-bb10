import bb.cascades 1.3

Page {
    id: searchPage

    property bool loading: false
    property bool pendingSearch: false
    property string queuedSearch: ""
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

    // requestFocus() is silently a no-op until the control is in the scene
    // tree, so focus must wait for the scene-change event, not onCreationCompleted.
    onAppSceneChanged: {
        if (appScene && navigationPane && navigationPane.top === searchPage) {
            focusField();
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
        if (!detail) {
            // The detail document failed to load; keep the user on SearchPage
            // with a visible message instead of silently doing nothing.
            errorLabel.text = "Could not open flight details";
            errorLabel.visible = true;
            return;
        }
        detail.flightInfo = flight;
        navigationPane.push(detail);
    }

    function focusField() {
        // Not in the scene tree yet: requestFocus() would be a no-op.
        if (!appScene) {
            return false;
        }
        flightNr.requestFocus();
        return true;
    }

    function cancelPendingSearch() {
        if (!pendingSearch) {
            return;
        }
        flightService.cancelSearch();
        pendingSearch = false;
        loading = false;
    }

    function searchNumber(number) {
        var trimmed = number ? ("" + number).replace(/^\s+|\s+$/g, "") : "";
        if (trimmed === "") {
            return;
        }
        if (navigationPane.top !== searchPage) {
            // RecentPage pops before triggering the search. Wait until this
            // page is top again: onFlightReady()/onSearchFailed() ignore
            // results that arrive during the pop transition.
            queuedSearch = trimmed;
            return;
        }
        flightNr.text = trimmed;
        doSearch();
    }

    function drainQueuedSearch() {
        if (queuedSearch === "" || navigationPane.top !== searchPage) {
            return;
        }
        var number = queuedSearch;
        queuedSearch = "";
        flightNr.text = number;
        doSearch();
    }

    function onPageBecameTop() {
        focusField();
        drainQueuedSearch();
    }

    function openSettings() {
        cancelPendingSearch();
        var settings = settingsDef.createObject();
        settings.openedFromTutorial = false;
        navigationPane.push(settings);
    }

    function openRecent() {
        cancelPendingSearch();
        var recent = recentDef.createObject();
        if (!recent) {
            // A failed QML document loads as null; keep the user on SearchPage.
            errorLabel.text = "Could not open recent searches";
            errorLabel.visible = true;
            return;
        }
        navigationPane.push(recent);
    }

    function openAbout() {
        cancelPendingSearch();
        var about = aboutDef.createObject();
        if (!about) {
            errorLabel.text = "Could not open About";
            errorLabel.visible = true;
            return;
        }
        navigationPane.push(about);
    }

    onCreationCompleted: {
        flightService.searchStarted.connect(onSearchStarted);
        flightService.searchFailed.connect(onSearchFailed);
        flightService.flightReady.connect(onFlightReady);
    }

    function cleanup() {
        // Never leave an in-flight search or a stuck loading state behind
        // when navigating away or popping this page. main.qml calls this
        // before destroying a page because the BB10 Cascades QML engine
        // rejects Component.onDestruction ("Non-existent attached object").
        flightService.cancelSearch();
        pendingSearch = false;
        loading = false;
    }

    actions: [
        ActionItem {
            title: "Recent searches"
            imageSource: "asset:///icons/ic_recent.png"
            ActionBar.placement: ActionBarPlacement.OnBar
            shortcuts: [ Shortcut { key: "r" } ]
            enabled: recentStore.recentLimit > 0 && recentStore.recents.length > 0
            onTriggered: searchPage.openRecent()
        },
        ActionItem {
            title: "Settings"
            imageSource: "asset:///icons/ic_settings.png"
            ActionBar.placement: ActionBarPlacement.InOverflow
            shortcuts: [ Shortcut { key: "s" } ]
            onTriggered: searchPage.openSettings()
        },
        ActionItem {
            title: "About"
            imageSource: "asset:///icons/ic_about.png"
            ActionBar.placement: ActionBarPlacement.InOverflow
            shortcuts: [ Shortcut { key: "a" } ]
            onTriggered: searchPage.openAbout()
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
        },
        ComponentDefinition {
            id: recentDef
            source: "RecentPage.qml"
        },
        ComponentDefinition {
            id: aboutDef
            source: "AboutPage.qml"
        }
    ]
}
