import bb.cascades 1.3

Page {
    id: settingsPage

    property bool openedFromTutorial: false

    titleBar: TitleBar {
        title: "Settings"
    }

    content: ScrollView {
        Container {
            leftPadding: ui.du(4)
            rightPadding: ui.du(4)
            topPadding: ui.du(4)

            Label {
                text: "Airlabs api-key"
            }
            TextField {
                id: apiKeyField
                text: flightService.apiKey
                input {
                    submitKey: SubmitKey.Submit
                    onSubmitted: settingsPage.save()
                }
            }
            Button {
                text: "Save"
                horizontalAlignment: HorizontalAlignment.Fill
                onClicked: settingsPage.save()
            }
        }
    }

    function save() {
        flightService.apiKey = apiKeyField.text;
        if (openedFromTutorial) {
            navigationPane.navigateTo(navigationPane.at(0));
        } else {
            navigationPane.pop();
        }
    }

    actions: [
        ActionItem {
            title: "Save"
            imageSource: "asset:///icons/ic_save.png"
            ActionBar.placement: ActionBarPlacement.OnBar
            onTriggered: settingsPage.save()
        }
    ]
}
