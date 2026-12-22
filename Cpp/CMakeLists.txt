cmake_minimum_required(VERSION 3.25)

project(CRTDisplayKit LANGUAGES C CXX)

# A project that adds this directory gets the two libraries, crtdisplaykit::crtdisplaykit and crtdisplaykit::vulkan;
# the programs and tests build by default only when this is the project being built.
option(CRTDISPLAYKIT_CLI "Build the crtdisplaykit command-line tool" ${PROJECT_IS_TOP_LEVEL})
option(CRTDISPLAYKIT_TESTS "Build the tests" ${PROJECT_IS_TOP_LEVEL})
option(CRTDISPLAYKIT_VIEWER "Build crtdisplaykit-viewer" ${PROJECT_IS_TOP_LEVEL})

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# The static C runtime, so that the programs run on Windows without the Visual C++ Redistributable. In another project,
# the libraries use the runtime that project chose, since MSVC links only one.
if(PROJECT_IS_TOP_LEVEL)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

# Each product rounds before it is added, as in the Swift renderers: no fused multiply-adds.
if(MSVC)
    add_compile_options(/utf-8 /EHsc /fp:precise)
    add_compile_definitions(_CRT_SECURE_NO_WARNINGS)
    set(CRTDISPLAYKIT_WARNINGS /W4 /permissive-)
else()
    add_compile_options(-ffp-contract=off)
    # Vulkan structures are initialized with their sType alone, the rest zero.
    set(CRTDISPLAYKIT_WARNINGS -Wall -Wextra -Wno-missing-field-initializers)
endif()

set(CRTDISPLAYKIT_REPOSITORY "${CMAKE_CURRENT_SOURCE_DIR}/..")

# Vulkan through volk and the Khronos headers, both vendored, so no Vulkan SDK is needed.
add_library(crtdisplaykit_volk STATIC ThirdParty/volk/volk.c)
target_include_directories(crtdisplaykit_volk SYSTEM PUBLIC ThirdParty/volk ThirdParty/Vulkan-Headers/include)
target_link_libraries(crtdisplaykit_volk PUBLIC ${CMAKE_DL_LIBS})

# lodepng decodes PNGs for the core and inflates the CRT-Geom Deluxe vectors for the tests.
add_library(crtdisplaykit_lodepng STATIC ThirdParty/lodepng/lodepng.cpp)
target_include_directories(crtdisplaykit_lodepng SYSTEM PUBLIC ThirdParty/lodepng)

# The portable core: the CPU renderers, PNG decoding, and C64 import, with no GPU.
add_library(crtdisplaykit STATIC
    Sources/Core/Core.cpp
    Sources/Core/CRTRenderer.cpp
    Sources/Core/PNG.cpp
    Sources/C64/C64ImportMapping.cpp
    Sources/C64/C64KnownPaletteData.cpp
    Sources/C64/C64PNGMetadata.cpp
    Sources/C64/C64Preparation.cpp
    Sources/C64/C64IndexedPNGEncoder.cpp
    Sources/C64/C64RelatedPhases.cpp
    Sources/VICE/VICEColorModel.cpp
    Sources/VICE/VICEConfiguration.cpp
    Sources/VICE/VICERenderEngine.cpp
    Sources/VICE/VICEPresentation.cpp
    Sources/VICE/VICERenderer.cpp
    Sources/CRTGeomDeluxe/CRTGeomDeluxeSettings.cpp
    Sources/CRTGeomDeluxe/CRTGeomDeluxeRenderer.cpp)
add_library(crtdisplaykit::crtdisplaykit ALIAS crtdisplaykit)
target_compile_features(crtdisplaykit PUBLIC cxx_std_20)
target_include_directories(crtdisplaykit PUBLIC Include PRIVATE Sources)
target_compile_options(crtdisplaykit PRIVATE ${CRTDISPLAYKIT_WARNINGS})
target_link_libraries(crtdisplaykit PRIVATE crtdisplaykit_lodepng)
find_package(Threads REQUIRED)
target_link_libraries(crtdisplaykit PUBLIC Threads::Threads)

# Both renderers on a Vulkan device, in compute shaders compiled ahead of time into Sources/Vulkan/ShaderCode.hpp.
add_library(crtdisplaykit_vulkan STATIC
    Sources/Vulkan/VulkanContext.cpp
    Sources/Vulkan/VulkanResources.cpp
    Sources/Vulkan/VICEVulkanStages.cpp
    Sources/Vulkan/CRTGeomDeluxeVulkanPasses.cpp
    Sources/Vulkan/CRTVulkanRenderer.cpp)
add_library(crtdisplaykit::vulkan ALIAS crtdisplaykit_vulkan)
target_include_directories(crtdisplaykit_vulkan PRIVATE Sources Sources/Vulkan)
target_compile_options(crtdisplaykit_vulkan PRIVATE ${CRTDISPLAYKIT_WARNINGS})
target_link_libraries(crtdisplaykit_vulkan PUBLIC crtdisplaykit crtdisplaykit_volk)

# The command-line tool, the Swift package's crtdisplaykit. It renders on the CPU, so it needs no GPU. crtdisplaykit_cli
# holds its commands for the console program and, on Windows, the job runner.
if(CRTDISPLAYKIT_CLI)
    add_library(crtdisplaykit_cli STATIC CLI/CLI.cpp)
    target_include_directories(crtdisplaykit_cli PUBLIC CLI)
    target_compile_options(crtdisplaykit_cli PRIVATE ${CRTDISPLAYKIT_WARNINGS})
    target_link_libraries(crtdisplaykit_cli PUBLIC crtdisplaykit PRIVATE crtdisplaykit_lodepng)

    add_executable(crtdisplaykit-cli CLI/Main.cpp)
    set_target_properties(crtdisplaykit-cli PROPERTIES OUTPUT_NAME crtdisplaykit)
    target_compile_options(crtdisplaykit-cli PRIVATE ${CRTDISPLAYKIT_WARNINGS})
    target_link_libraries(crtdisplaykit-cli PRIVATE crtdisplaykit_cli)

    # A Linux build that runs on any distribution: no shared libraries at all, the C library included.
    option(CRTDISPLAYKIT_STATIC_CLI "Link crtdisplaykit statically on Linux" OFF)
    if(CRTDISPLAYKIT_STATIC_CLI AND UNIX AND NOT APPLE)
        target_link_options(crtdisplaykit-cli PRIVATE -static)
    endif()

    # On Windows, crtdisplaykit-jobs runs the tool's commands from job files without opening a window; see CLI/JobRunner.cpp.
    if(WIN32)
        add_executable(crtdisplaykit-jobs WIN32 CLI/JobRunner.cpp)
        target_compile_definitions(crtdisplaykit-jobs PRIVATE UNICODE _UNICODE)
        target_compile_options(crtdisplaykit-jobs PRIVATE ${CRTDISPLAYKIT_WARNINGS})
        target_link_libraries(crtdisplaykit-jobs PRIVATE crtdisplaykit_cli shell32 user32)
    endif()
endif()

if(CRTDISPLAYKIT_TESTS)
    enable_testing()

    # The Swift tool's verification, run against this one.
    if(CRTDISPLAYKIT_CLI)
        find_package(Python3 COMPONENTS Interpreter)
        if(Python3_Interpreter_FOUND)
            add_test(NAME cli
                COMMAND "${Python3_EXECUTABLE}" "${CRTDISPLAYKIT_REPOSITORY}/Verification/CLI/verify_cli.py"
                    $<TARGET_FILE:crtdisplaykit-cli> --output-directory "${CMAKE_CURRENT_BINARY_DIR}/cli-check")
        else()
            message(STATUS "Skipping the cli test; Python 3 was not found")
        endif()
    endif()

    if(CRTDISPLAYKIT_CLI AND WIN32)
        add_executable(crtdisplaykit-job-runner-tests Tests/JobRunnerTests.cpp)
        target_compile_definitions(crtdisplaykit-job-runner-tests PRIVATE UNICODE _UNICODE)
        target_compile_options(crtdisplaykit-job-runner-tests PRIVATE ${CRTDISPLAYKIT_WARNINGS})
        target_include_directories(crtdisplaykit-job-runner-tests PRIVATE CLI)
        target_link_libraries(crtdisplaykit-job-runner-tests PRIVATE crtdisplaykit_lodepng)
        add_test(NAME job-runner
            COMMAND crtdisplaykit-job-runner-tests $<TARGET_FILE:crtdisplaykit-jobs>
                "${CRTDISPLAYKIT_REPOSITORY}/Tests/CRTDisplayKitTests/Resources/VICE/TestImages/strikeforce-320x200.png")
    endif()

    add_executable(crtdisplaykit-renderer-tests
        Tests/RendererTests.cpp
        Tests/Support/TestSupport.cpp)
    target_include_directories(crtdisplaykit-renderer-tests PRIVATE Tests Sources)
    target_compile_options(crtdisplaykit-renderer-tests PRIVATE ${CRTDISPLAYKIT_WARNINGS})
    target_link_libraries(crtdisplaykit-renderer-tests PRIVATE crtdisplaykit crtdisplaykit_lodepng)
    add_test(NAME renderers
        COMMAND crtdisplaykit-renderer-tests "${CRTDISPLAYKIT_REPOSITORY}/Tests/CRTDisplayKitTests/Resources")

    add_executable(crtdisplaykit-c64-import-tests
        Tests/C64ImportTests.cpp
        Tests/Support/TestSupport.cpp)
    target_include_directories(crtdisplaykit-c64-import-tests PRIVATE Tests Sources)
    target_compile_options(crtdisplaykit-c64-import-tests PRIVATE ${CRTDISPLAYKIT_WARNINGS})
    target_link_libraries(crtdisplaykit-c64-import-tests PRIVATE crtdisplaykit crtdisplaykit_lodepng)
    add_test(NAME c64-import COMMAND crtdisplaykit-c64-import-tests "${CRTDISPLAYKIT_REPOSITORY}")

    # The same vectors through the Vulkan renderer: VICE exactly, CRT-Geom Deluxe within its tolerance.
    add_executable(crtdisplaykit-vulkan-renderer-tests
        Tests/RendererTests.cpp
        Tests/Support/TestSupport.cpp)
    target_compile_definitions(crtdisplaykit-vulkan-renderer-tests PRIVATE CRTDISPLAYKIT_TEST_VULKAN)
    target_include_directories(crtdisplaykit-vulkan-renderer-tests PRIVATE Tests Sources)
    target_compile_options(crtdisplaykit-vulkan-renderer-tests PRIVATE ${CRTDISPLAYKIT_WARNINGS})
    target_link_libraries(crtdisplaykit-vulkan-renderer-tests PRIVATE crtdisplaykit_vulkan crtdisplaykit_lodepng)
    add_test(NAME vulkan-renderers
        COMMAND crtdisplaykit-vulkan-renderer-tests "${CRTDISPLAYKIT_REPOSITORY}/Tests/CRTDisplayKitTests/Resources")

    add_executable(crtdisplaykit-vice-vulkan-stage-tests
        Tests/VICEVulkanStageTests.cpp
        Tests/Support/TestSupport.cpp)
    target_include_directories(crtdisplaykit-vice-vulkan-stage-tests PRIVATE Tests Sources/Vulkan)
    target_compile_options(crtdisplaykit-vice-vulkan-stage-tests PRIVATE ${CRTDISPLAYKIT_WARNINGS})
    target_link_libraries(crtdisplaykit-vice-vulkan-stage-tests PRIVATE crtdisplaykit_vulkan)
    add_test(NAME vice-vulkan-stages
        COMMAND crtdisplaykit-vice-vulkan-stage-tests
            "${CRTDISPLAYKIT_REPOSITORY}/Tests/CRTDisplayKitTests/Resources/VICE/stage-vectors.json")
endif()

# The viewer: GLFW for the window, Vulkan for presenting. On Linux it uses X11, which Wayland desktops and WSLg
# provide through XWayland, and is skipped without the X11 development headers GLFW needs.
set(CRTDISPLAYKIT_VIEWER_REASON "")
if(CRTDISPLAYKIT_VIEWER AND UNIX AND NOT APPLE)
    find_package(X11)
    foreach(header IN ITEMS X11_X11_INCLUDE_PATH X11_Xrandr_INCLUDE_PATH X11_Xinerama_INCLUDE_PATH
            X11_Xkb_INCLUDE_PATH X11_Xcursor_INCLUDE_PATH X11_Xi_INCLUDE_PATH X11_Xshape_INCLUDE_PATH)
        if(NOT ${header})
            set(CRTDISPLAYKIT_VIEWER_REASON "${CRTDISPLAYKIT_VIEWER_REASON} ${header}")
        endif()
    endforeach()
endif()
if(CRTDISPLAYKIT_VIEWER AND CRTDISPLAYKIT_VIEWER_REASON)
    message(STATUS "Skipping crtdisplaykit-viewer; missing X11 headers:${CRTDISPLAYKIT_VIEWER_REASON}")
elseif(CRTDISPLAYKIT_VIEWER)
    set(GLFW_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
    set(GLFW_BUILD_TESTS OFF CACHE BOOL "" FORCE)
    set(GLFW_BUILD_DOCS OFF CACHE BOOL "" FORCE)
    set(GLFW_INSTALL OFF CACHE BOOL "" FORCE)
    set(GLFW_BUILD_WAYLAND OFF CACHE BOOL "" FORCE)
    add_subdirectory(ThirdParty/glfw EXCLUDE_FROM_ALL SYSTEM)

    add_executable(crtdisplaykit-viewer Examples/Viewer/Viewer.cpp)
    target_compile_options(crtdisplaykit-viewer PRIVATE ${CRTDISPLAYKIT_WARNINGS})
    # A console program, so that its errors and the output it reports stay visible.
    target_link_libraries(crtdisplaykit-viewer PRIVATE crtdisplaykit crtdisplaykit_vulkan glfw)
endif()
