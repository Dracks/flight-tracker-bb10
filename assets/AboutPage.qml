import bb.cascades 1.3

Page {
    id: aboutPage

    titleBar: TitleBar {
        title: "About"
    }

    content: ScrollView {
        Container {
            leftPadding: ui.du(4)
            rightPadding: ui.du(4)
            topPadding: ui.du(6)
            bottomPadding: ui.du(4)

            ImageView {
                imageSource: "asset:///icon.png"
                horizontalAlignment: HorizontalAlignment.Center
                preferredWidth: ui.du(20)
                preferredHeight: ui.du(20)
                scalingMethod: ScalingMethod.AspectFit
            }

            Label {
                text: "Flight Tracker"
                horizontalAlignment: HorizontalAlignment.Center
                textStyle.fontSize: FontSize.XLarge
                topMargin: ui.du(2)
            }

            Label {
                text: "Version 0.1.0"
                horizontalAlignment: HorizontalAlignment.Center
            }

            Label {
                text: "Flight data by Airlabs"
                textStyle.fontWeight: FontWeight.Bold
                topMargin: ui.du(4)
            }

            Label {
                text: "https://gitlab.com/dracks/flight-tracker-slx"
                multiline: true
            }

            Label {
                text: "Thanks: Poetaster"
                topMargin: ui.du(4)
            }
        }
    }
}
