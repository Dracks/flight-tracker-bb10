import bb.cascades 1.3

NavigationPane {
    id: navigationPane

    SearchPage {
        id: searchPage
    }

    function cleanupPage(target) {
        if (target && typeof target.cleanup === "function") {
            target.cleanup();
        }
    }

    onPopTransitionEnded: {
        if (page) {
            cleanupPage(page);
            page.destroy();
        }
    }

    // Note: do not destroy pages in onNavigateToTransitionEnded. navigateTo()
    // is used to jump from the tutorial/settings flow back to the SearchPage,
    // and `pages` at that point contains the live destination page. Destroying
    // it (as an earlier version did) deleted the page currently on screen.

    onTopChanged: {
        if (page === searchPage) {
            searchPage.onPageBecameTop();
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
