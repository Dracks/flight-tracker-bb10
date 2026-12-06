# FlightTracker BB10 Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Systematically resolve all outstanding review findings (C1, I1, I2, I3, M1, M2, M3, M4) and write comprehensive failing (RED) and passing (GREEN) tests for the core search, navigation, and detail views of the FlightTracker BB10 port.

**Architecture:** The fix focuses on refining the QML frontend's interaction with the `NavigationPane` and `flightService`. Key changes involve replacing incorrect lifecycle event usage (e.g., `onCreationCompleted` for focus) with proper QML scene/property bindings and ensuring robust asynchronous state management across page transitions.

**Tech Stack:** QML 2.x, bb.cascades 1.3, C++, JSONDataAccess.

**Spec:** docs/superpowers/plans/2026-12-04-flight-tracker-bb10.md

## Global Constraints

- Must target `bb10-arm`.
- QML must be included as plain assets under `assets/`.
- Must use device-local times (`new Date(ts * 1000)`).
- Error handling must use inline error labels instead of modal dialogs.
- All tests must be automated and self-verifying.

## Review Focus

- **Navigation State Integrity:** Ensure `NavigationPane.top` is never called as a method, only referenced as a read-only property, and that page transitions correctly manage focus and destruction.
- **Search State Resilience:** Ensure that search operations (both initial and repeat) are correctly cancelled and cleaned up when the user navigates away or the page is destroyed, preventing "stuck loading" states.
- **UI Completeness:** Ensure all informational labels (like "Updated on:") are conditionally visible and do not display blank/incomplete strings.
- **Error Transparency:** Ensure raw HTTP error strings are not exposed directly to the user interface.
- **Display Formatting:** Ensure strings like "Gate: X Terminal " are properly formatted and stripped of unnecessary characters.

---
### Task 1: Navigation and Focus Lifecycle Correction (C1, M3)

**Goal:** Correct the misuse of `NavigationPane.top` and implement the proper focus lifecycle using QML scene change events.

**Files:**
- Modify: `assets/main.qml`
- Modify: `assets/SearchPage.qml`
- Test: `tests/qml_navigation.test.js` (Update existing focus tests)

**Interfaces:**
- Consumes: `flightService.apiKey`
- Produces: Correctly focused `SearchPage` on top.

- [ ] **Step 1: Write the failing test for focus lifecycle**
    *   *Hypothesized failure:* The current implementation in `SearchPage.qml` uses `onCreationCompleted` to request focus, which fails because the element isn't in the scene tree yet.
    *   Test should assert that focus is not available immediately after creation, but becomes available after `Application.scene` is ready.

```javascript
// Test code to confirm focus relies on scene change, not creation completion
function test_focus_waits_for_scene_change() {
    // Setup SearchPage
    // Assert that page.focusField() fails if called immediately post-creation
    // Assert that page.focusField() succeeds only after onAppSceneChanged fires
}
```

- [ ] **Step 2: Run test to verify it fails (or confirm current state)**

Run: `pytest tests/qml_navigation.test.js::test_focus_waits_for_scene_change -v`
Expected: FAIL (if bug exists)

- [ ] **Step 3: Implement correct focus logic in `assets/SearchPage.qml`**
    *   Replace any focus request in `onCreationCompleted` with a binding or a call inside `onAppSceneChanged` (or a similar scene-ready event).
    *   Ensure the focus call uses the correct element ID.

- [ ] **Step 4: Run tests to verify it passes**

Run: `pytest tests/qml_navigation.test.js::test_focus_waits_for_scene_change -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add assets/SearchPage.qml tests/qml_navigation.test.js
git commit -m "fix: correct SearchPage focus lifecycle using scene events"
```

---
### Task 2: Search State Resilience and Cleanup (I1, I2, M4)

**Goal:** Ensure that search operations (pending and repeat) are always properly cancelled and cleaned up when the user navigates away or the page is popped/destroyed.

**Files:**
- Modify: `assets/SearchPage.qml`
- Modify: `assets/FlightDetailPage.qml`
- Test: `tests/qml_navigation.test.js` (Add state cleanup tests)

**Interfaces:**
- Consumes: `flightService.cancelSearch()`
- Produces: State flags (`pendingSearch`/`pendingRepeat`) are correctly reset upon destruction/transition.

- [ ] **Step 1: Write the failing test for search cancellation on exit**
    *   Test should simulate a search being initiated on `SearchPage`, followed by immediate navigation away before the search completes.
    *   Assertion must verify that `flightService.cancelSearch()` was called.

```javascript
// Test code to confirm search cancellation on page destruction
function test_search_is_cancelled_on_exit() {
    // Simulate search start
    // Simulate navigation away from SearchPage before search resolves
    // Assert that the cancellation flag was set/API was called
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/qml_navigation.test.js::test_search_is_cancelled_on_exit -v`
Expected: FAIL

- [ ] **Step 3: Implement state cleanup in `assets/SearchPage.qml` and `assets/FlightDetailPage.qml`**
    *   Implement cleanup logic (calling `flightService.cancelSearch()`) within the destruction/pop events of both pages (e.g., `Component.onDestruction` or `onPopTransitionEnded` hook).
    *   Ensure `pendingSearch` and `pendingRepeat` flags are reset to `false` upon cleanup.

- [ ] **Step 4: Run tests to verify it passes**

Run: `pytest tests/qml_navigation.test.js::test_search_is_cancelled_on_exit -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add assets/SearchPage.qml assets/FlightDetailPage.qml tests/qml_navigation.test.js
git commit -m "fix: ensure search and repeat operations are cancelled on navigation exit"
```

---
### Task 3: UI Integrity and Error Handling (M2, I3, M1)

**Goal:** Fix display bugs related to blank labels, improper formatting, and leaking raw HTTP error strings.

**Files:**
- Modify: `assets/FlightDetailPage.qml`
- Modify: `assets/components/flightlogic.js`
- Test: `tests/qml_navigation.test.js` (Add display validation tests)

**Interfaces:**
- Consumes: `FlightData` (structured data) and `APIError` (structured error)
- Produces: Cleanly formatted UI strings and visible/hidden elements.

- [ ] **Step 1: Write the failing test for empty label visibility (M2)**
    *   Test should assert that when `timestamp` is null/empty, the "Updated on:" label is completely hidden or explicitly set to an empty string that doesn't trigger a visible label.

```javascript
// Test code to assert label visibility logic
function test_updated_label_hides_when_empty() {
    // Mock flight data with missing timestamp
    // Assert that the label's visible property is false
}
```

- [ ] **Step 2: Write the failing test for raw error string exposure (I3)**
    *   Test should mock a network failure returning a raw HTTP error (e.g., "500 Internal Server Error") and assert that the UI displays a user-friendly message instead of the raw string.

```javascript
// Test code to assert user-friendly error message
function test_raw_http_error_is_sanitized() {
    // Mock flightService to return a raw error string
    // Assert that the UI displays a generic, safe message
}
```

- [ ] **Step 3: Implement data sanitation and display logic**
    *   In `assets/components/flightlogic.js`, ensure that all displayed data (especially timestamps and error messages) is validated, formatted, or sanitized before being passed to the QML view.
    *   In `assets/FlightDetailPage.qml`, adjust the visibility logic for the "Updated on:" label.
    *   Address the specific formatting issue (`Gate: X Terminal `) in the relevant display component.

- [ ] **Step 4: Run tests to verify it passes**

Run: `pytest tests/qml_navigation.test.js::test_updated_label_hides_when_empty -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add assets/FlightDetailPage.qml assets/components/flightlogic.js tests/qml_navigation.test.js
git commit -m "refactor: fix UI integrity, error display, and data sanitation"
```