# Business Plan — Android app

This repository builds the **standalone Android APK** for Business Plan.

- The app interface (screens, menus, dashboard, reports, forms and settings) is bundled inside the APK.
- It does **not** open the Business Plan website as its screen.
- Sign-in, workspaces, saved records and receipt uploads use the Business Plan backend at https://business-plan.higgsfield.app, so an internet connection is needed for those shared/server-backed features.
- Each person can install the same APK and create or restore their own workspace.

## Build and download

Open **Actions → Build Android APK**. When the workflow succeeds, open its run and download the **business-plan-standalone-apk** artifact.

The generated APK is a debug-signed installable build for sharing/testing. A Play Store release would require a separate release-signing setup.
