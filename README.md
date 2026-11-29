# Business Plan — Android wrapper

This repository builds an Android APK for the existing Business Plan web app.

- App: https://business-plan.higgsfield.app
- Build: GitHub Actions workflow **Build Android APK**
- Output: `business-plan-debug-apk` workflow artifact

## Important

This APK opens the existing hosted Business Plan service inside a native Android shell. It therefore needs an internet connection for sign-in, workspace data, uploads, and other server-backed features. It is not a fully offline/local-data Android app. The website and its database are not copied or changed by this wrapper.

To build: open **Actions → Build Android APK → Run workflow**, or push a commit to `main`. Download the APK from the completed run's **Artifacts** section.
