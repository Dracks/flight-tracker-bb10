import bb.cascades 1.3
import "flightlogic.js" as FlightLogic

Container {
    id: flightTime

    property variant flightInfo: ({})
    property string prefix: "dep"
    property string sectionTitle: "Departure"

    horizontalAlignment: HorizontalAlignment.Fill

    function cityText() {
        var city = flightInfo ? flightInfo[prefix + "_city"] : "";
        return city ? city : "unknown";
    }

    Header {
        title: flightTime.sectionTitle
        mode: HeaderMode.Plain
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        textStyle.fontSize: FontSize.Large
        topMargin: ui.du(1)
        text: flightTime.cityText()
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        textStyle.fontSize: FontSize.XXLarge
        text: FlightLogic.timeText(flightTime.flightInfo, flightTime.prefix)
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        textStyle.fontSize: FontSize.Small
        textStyle.color: Color.create("#7f8c8d")
        text: FlightLogic.timeKind(flightTime.flightInfo, flightTime.prefix)
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        textStyle.color: Color.create("#c0392b")
        topMargin: ui.du(1)
        visible: text !== ""
        text: FlightLogic.delayText(flightTime.flightInfo, flightTime.prefix)
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        topMargin: ui.du(1)
        visible: text !== ""
        text: FlightLogic.gateText(flightTime.flightInfo, flightTime.prefix)
    }
}
