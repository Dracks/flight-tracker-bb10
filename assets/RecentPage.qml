import bb.cascades 1.3

Page {
    id: recentPage

    property bool hasRecents: false

    titleBar: TitleBar {
        title: "Recent searches"
    }

    content: Container {
        layout: DockLayout {}

        ListView {
            horizontalAlignment: HorizontalAlignment.Fill
            verticalAlignment: VerticalAlignment.Fill
            visible: recentPage.hasRecents
            dataModel: ArrayDataModel {
                id: recentModel
            }
            listItemComponents: [
                ListItemComponent {
                    StandardListItem {
                        title: ListItemData.flight_iata
                        description: "Searched " + ListItemData.search_count + " time(s)"
                    }
                }
            ]
            onTriggered: {
                var item = recentModel.data(indexPath);
                if (item && item.flight_iata) {
                    recentPage.triggerSearch(item.flight_iata);
                }
            }
        }

        Label {
            horizontalAlignment: HorizontalAlignment.Center
            verticalAlignment: VerticalAlignment.Center
            text: "No recent searches yet"
            visible: !recentPage.hasRecents
        }
    }

    function refresh() {
        recentModel.clear();
        var items = recentStore.recents;
        for (var i = 0; i < items.length; i++) {
            recentModel.append(items[i]);
        }
        hasRecents = items.length > 0;
    }

    function triggerSearch(number) {
        var root = navigationPane.at(0);
        navigationPane.pop();
        if (root && typeof root.searchNumber === "function") {
            root.searchNumber(number);
        }
    }

    onCreationCompleted: {
        refresh();
    }

    actions: [
        ActionItem {
            title: "Clear"
            imageSource: "asset:///icons/ic_clear.png"
            shortcuts: [ Shortcut { key: "c" } ]
            onTriggered: {
                recentStore.clear();
                recentPage.refresh();
            }
        }
    ]
}
