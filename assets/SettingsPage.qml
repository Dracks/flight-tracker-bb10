import bb.cascades 1.3

Page {
    id: settingsPage

    property bool openedFromTutorial: false
    property variant recentLimitValues: [0, 10, 20, 50]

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
            Label {
                text: "Recent flights to keep"
            }
            DropDown {
                id: recentLimitDropdown
                options: [
                    Option { text: "0"; value: 0 },
                    Option { text: "10"; value: 10 },
                    Option { text: "20"; value: 20 },
                    Option { text: "50"; value: 50 }
                ]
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
        var index = recentLimitDropdown.selectedIndex;
        if (index < 0) {
            index = 1;
        }
        recentStore.recentLimit = recentLimitValues[index];
        if (openedFromTutorial) {
            navigationPane.navigateTo(navigationPane.at(0));
        } else {
            navigationPane.pop();
        }
    }

    onCreationCompleted: {
        var limit = recentStore.recentLimit;
        var index = 1;
        for (var i = 0; i < recentLimitValues.length; i++) {
            if (recentLimitValues[i] === limit) {
                index = i;
                break;
            }
        }
        recentLimitDropdown.selectedIndex = index;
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
