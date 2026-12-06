cmake_minimum_required(VERSION 3.20)
project(flighttracker LANGUAGES CXX)

set(CMAKE_RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/arm/o.le-v7-g")

include(BB10Qt4)
qt4_wrap_cpp(MOC_SOURCES src/flightservice.h src/recentstore.h)

add_executable(flighttracker
    src/main.cpp
    src/flightservice.cpp
    src/recentstore.cpp
    ${MOC_SOURCES}
)

target_include_directories(flighttracker PRIVATE src)

target_link_libraries(flighttracker PRIVATE
    bbcascades
    bbdata
    QtDeclarative
    QtScript
    QtSvg
    QtSql
    sqlite3
    z
    QtXmlPatterns
    QtGui
    QtNetwork
    socket
    QtCore
)
