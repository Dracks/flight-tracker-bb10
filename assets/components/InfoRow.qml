import bb.cascades 1.3

Container {
    id: infoRow

    property string label: ""
    property string value: ""

    horizontalAlignment: HorizontalAlignment.Fill
    layout: StackLayout {
        orientation: LayoutOrientation.LeftToRight
    }

    Label {
        text: infoRow.label
        textStyle.color: Color.create("#7f8c8d")
        verticalAlignment: VerticalAlignment.Top
    }
    Label {
        text: infoRow.value
        layoutProperties: StackLayoutProperties {
            spaceQuota: 1
        }
        horizontalAlignment: HorizontalAlignment.Fill
        verticalAlignment: VerticalAlignment.Top
        leftMargin: ui.du(1)
        multiline: true
        textStyle.textAlign: TextAlign.Right
    }
}
