# Business Plan — Android app

This repository builds the existing Business Plan Android APK. The original Business Plan interface and its sections are retained.

## Offline-first storage

- Workspace identity, customers, suppliers, products, orders, purchases, payments, expenses, returns, reminders, stock movements, activity and settings are stored on the device in IndexedDB.
- The app API endpoints are handled locally; the APK does not need the Business Plan website or a hosting backend for everyday records.
- Customer orders support a payment due date, delivery method, courier/provider, tracking reference and link, recipient phone, delivery address and shipping charge.
- Order advances and later payments are tracked against the order balance. Due dates create reminders.
- Purchases, receipts, stock, expenses, reports and JSON backup/restore use local records.
- New workspaces are local to that phone. To move records to another phone, create a workspace there and restore a Business Plan JSON backup. Workspace ID and recovery code alone do not transfer device storage.
- Uninstalling the app or clearing its storage can remove local records. Export a backup regularly and keep it somewhere safe.

## Build and download

Open **Actions → Build Android APK**. When the workflow succeeds, open its run and download the **business-plan-standalone-apk** artifact.

The generated APK is a debug-signed installable build for testing. A Play Store release requires separate release signing.
