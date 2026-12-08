import bb.cascades 1.3

Page {
    id: tutorialPage

    titleBar: TitleBar {
        title: "Need api-keys to work"
    }

    content: ScrollView {
        Container {
            leftPadding: ui.du(4)
            rightPadding: ui.du(4)
            topPadding: ui.du(4)

            Label {
                text: "In order to work you need an api-key from https://airlabs.co/."
                multiline: true
            }
            Label {
                text: "You need to create a user and then when the user is created they will provide to you with an api-key."
                multiline: true
            }
            Label {
                text: "Once you have the key, you need to go to the settings and add the key there. Use the following button."
                multiline: true
            }
            Button {
                text: "Settings"
                horizontalAlignment: HorizontalAlignment.Center
                onClicked: tutorialPage.openSettings()
            }
            Label {
                text: "Once is set, you can open the settings screen from the menu."
                multiline: true
            }
        }
    }

    function openSettings() {
        var settings = settingsDef.createObject();
        settings.openedFromTutorial = true;
        navigationPane.push(settings);
    }

    function onApiKeyChanged() {
        if (flightService.apiKey && navigationPane && navigationPane.top === tutorialPage) {
            navigationPane.pop();
        }
    }

    onCreationCompleted: {
        flightService.apiKeyChanged.connect(onApiKeyChanged);
    }

    actions: [
        ActionItem {
            title: "Settings"
            imageSource: "asset:///icons/ic_settings.png"
            ActionBar.placement: ActionBarPlacement.OnBar
            shortcuts: [ Shortcut { key: "s" } ]
            onTriggered: tutorialPage.openSettings()
        }
    ]

    attachedObjects: [
        ComponentDefinition {
            id: settingsDef
            source: "SettingsPage.qml"
        }
    ]
}
