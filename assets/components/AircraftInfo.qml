import bb.cascades 1.3

Container {
    id: aircraftInfo

    property variant flightInfo: ({})

    visible: !!(flightInfo && flightInfo.aircraft_icao)

    function field(name) {
        var value = flightInfo ? flightInfo[name] : undefined;
        if (value === undefined || value === null || value === "") {
            return "unknown";
        }
        return value;
    }

    Label {
        text: "Airplane info"
        textStyle.fontWeight: FontWeight.Bold
    }
    Label {
        text: "Code: " + aircraftInfo.field("aircraft_icao")
    }
    Label {
        text: "Model: " + aircraftInfo.field("model")
    }
    Label {
        text: "Type: " + aircraftInfo.field("type")
    }
    Label {
        text: "Engine: " + aircraftInfo.field("engine") + " (" + aircraftInfo.field("engine_count") + ")"
    }
    Label {
        text: "Aircraft age: " + aircraftInfo.field("age")
    }
}
