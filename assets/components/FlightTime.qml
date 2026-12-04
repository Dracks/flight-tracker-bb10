import bb.cascades 1.3
import "flightlogic.js" as FlightLogic

Container {
    id: flightTime

    property variant flightInfo: ({})
    property string prefix: "dep"
    property string sectionTitle: "Departure"

    function cityText() {
        var city = flightInfo ? flightInfo[prefix + "_city"] : "";
        return city ? city : "unknown";
    }

    Label {
        text: flightTime.sectionTitle
        textStyle.fontWeight: FontWeight.Bold
    }
    Label {
        text: flightTime.cityText()
        textStyle.fontSize: FontSize.Large
    }
    Label {
        text: FlightLogic.timeText(flightTime.flightInfo, flightTime.prefix)
        textStyle.fontSize: FontSize.XXLarge
    }
    Label {
        text: FlightLogic.timeKind(flightTime.flightInfo, flightTime.prefix)
    }
    Label {
        visible: text !== ""
        text: FlightLogic.delayText(flightTime.flightInfo, flightTime.prefix)
        textStyle.color: Color.create("#c0392b")
    }
    Label {
        visible: text !== ""
        text: FlightLogic.gateText(flightTime.flightInfo, flightTime.prefix)
    }
}
