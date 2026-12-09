import bb.cascades 1.3

Container {
    id: aircraftInfo

    property variant flightInfo: ({})

    visible: !!(flightInfo && flightInfo.aircraft_icao)
    horizontalAlignment: HorizontalAlignment.Fill

    function field(name) {
        var value = flightInfo ? flightInfo[name] : undefined;
        if (value === undefined || value === null || value === "") {
            return "unknown";
        }
        return value;
    }

    Header {
        title: "Airplane info"
        mode: HeaderMode.Plain
    }
    InfoRow {
        label: "Code"
        value: aircraftInfo.field("aircraft_icao")
        topMargin: ui.du(1)
    }
    InfoRow {
        label: "Model"
        value: aircraftInfo.field("model")
        topMargin: ui.du(1)
    }
    InfoRow {
        label: "Type"
        value: aircraftInfo.field("type")
        topMargin: ui.du(1)
    }
    InfoRow {
        label: "Engine"
        value: aircraftInfo.field("engine") + " (" + aircraftInfo.field("engine_count") + ")"
        topMargin: ui.du(1)
    }
    InfoRow {
        label: "Aircraft age"
        value: aircraftInfo.field("age")
        topMargin: ui.du(1)
    }
}
