import bb.cascades 1.3

NavigationPane {
    id: navigationPane

    SearchPage {
        id: searchPage
    }

    onPopTransitionEnded: {
        if (page) {
            page.destroy();
        }
    }

    onNavigateToTransitionEnded: {
        for (var i = 0; i < pages.length; ++i) {
            if (pages[i]) {
                pages[i].destroy();
            }
        }
    }

    onTopChanged: {
        if (page === searchPage) {
            searchPage.focusField();
        }
    }

    onCreationCompleted: {
        if (!flightService.apiKey) {
            var tutorial = tutorialDef.createObject();
            navigationPane.push(tutorial);
        }
    }

    attachedObjects: [
        ComponentDefinition {
            id: tutorialDef
            source: "TutorialPage.qml"
        }
    ]
}
