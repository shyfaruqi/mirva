# Household sync

## Invite family from Mirva

1. Open **Share plan → Create household** and choose OneDrive or Google Drive. Sign in, check the account shown and confirm **Save to my drive**. Mirva creates a dedicated folder for one budget. Everyone uses separate accounts on that provider. A Microsoft account and a Google account cannot join opposite ends of the same budget.
2. Select **Invite family**. Enter one email address, choose view-only or edit access, review what will be shared and confirm. The provider sends the invitation. An existing grant may already allow broader access. Manage or revoke access through your drive.
3. Recipients can use the mobile link where supported, or open **Share plan → Join with a code** and paste the MV1 code. If the provider omits the message, the sender can copy the code from the confirmation screen. Sign in with the invited account. Check the budget and role before joining. A separate local checking account is added.
4. Each synced revision contains the entire budget in readable JSON. Members can retain copies even after removal. Disconnecting keeps a local copy. Editors can change or delete files using the provider outside Mirva. Reserve edit access for trusted people.

Mirva has no account server. Cloud identifiers stay in the local binding, separate from shared budget data. The code identifies the drive, folder, root revision and requested role. It contains no bearer token. The provider enforces access.

### Local preview

Run `npm run build:web` followed by `node tests/invites.cjs`. Open http://127.0.0.1:58249/ and keep the landing page open for the simulated email. Use family@example.com. The server substitutes sign-in in its response only, blocks external requests and uses isolated browser storage with synthetic data. Refresh the landing page for another session. Use the same browser for both tabs. Avoid real personal information in this preview.

### Provider configuration for live testing

Use separate development client registrations. Never check credentials into source control. A local review requires no live registrations.

- Microsoft personal accounts use delegated `Files.ReadWrite.All` for shared files. Request offline access on native platforms. Configure `EXPO_PUBLIC_MICROSOFT_WEB_ID` for a SPA with the exact origin plus `/auth.html`, `EXPO_PUBLIC_MICROSOFT_NATIVE_ID` with `mirva://oauth`, and `MIRVA_MICROSOFT_DESKTOP_ID` with a public desktop loopback redirect of `http://localhost`.
- Google uses the [restricted Drive scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) for access to another user's shared revisions without file selection. Assess narrower scopes and complete applicable verification before public release. Configure `EXPO_PUBLIC_GOOGLE_WEB_ID` for the browser origin. Register iOS bundle ID and Android package plus signing certificate, then set `EXPO_PUBLIC_GOOGLE_IOS_ID` and `EXPO_PUBLIC_GOOGLE_ANDROID_ID`. Android uses the package and certificate for identity. Use native builds with the sign-in plugin. Browser Google access is in memory and needs sign-in again on reload or expiry.
- For Windows use a Google **Desktop app** client with `MIRVA_GOOGLE_DESKTOP_ID` and `MIRVA_GOOGLE_DESKTOP_SECRET`. The installed-app credential can be extracted from distributed software. Never use confidential web server credentials. Set desktop variables when building Rust. The default browser returns to a temporary loopback listener and refresh tokens use Windows Credential Manager. Windows uses the paste code flow.
- Test real notification delivery, sharing roles, cancellation, sign-in expiry, device restarts, revoked access and simultaneous edits with two test accounts per service. Verify the Windows CSP allows the issued OneDrive download host. Review privacy disclosures and Store requirements before shipping.

## Manual folder option

Mirva reads and writes files in a folder you choose. The drive app signs you in, transfers files and enforces permissions. Mirva does not collect credentials or maintain an account directory. One household uses one folder. The storage dropdown provides instructions and labels the connection. Always check the selected folder in the system picker.

## Set up the first device

1. Sign in to OneDrive or Google Drive for desktop. Create a dedicated empty folder for the household under the drive and keep it available offline. For a test without uploads, use **Local folder** outside any synced drive.
2. In Mirva choose the checking account to share. Open **Share → Use a folder instead**, select storage and choose **Create a household**. Select the empty folder and check the account and folder names before starting.
3. Share that folder with named family members using the drive's own sharing controls. Give editors write access and viewers read access. Avoid public links. Revisions are plain JSON and include balances, income, debts, bills, savings and history for that one account. Anyone who can read the folder can keep a copy.

## Join on another device

1. Accept the invitation using your own account on the same provider. Add a shortcut to My files in OneDrive or My Drive in Google Drive if needed.
2. On the other device, open **Share → Use a folder instead**, select the provider and choose **Join as editor** or **Join as viewer**. Choose the same folder and verify the household before joining. Mirva adds a separate checking account. Personal accounts and notification preferences remain on the device.
3. Viewers can read the entire shared plan. The view-only setting prevents writes through Mirva. Set read-only access at the drive too. Provider restrictions may prevent a read-only folder from appearing in the device picker.

Manual sync on Windows requires a folder visible in File Explorer. iCloud Drive is also usable when iCloud for Windows exposes the shared folder. Mobile access depends on the drive app providing a readable directory to the system folder picker, with file creation for editors. Some providers only offer individual files. In that case use **Export this plan** and **Import a copy** for manual exchange. Reconnect if the OS expires access. Browser support requires a secure context and directory picker support.

## Updates and recovery

Mirva saves the plan locally, checks the folder after edits, on foreground and every 15 seconds while active. **Folder checked** confirms local access only. Cloud delivery depends on the provider. Local changes wait when the directory is unavailable. **Reconnect folder** verifies the original household.

Each shared revision contains a snapshot and references earlier revisions. Keep these files together and do not rename or prune them. Revision storage grows with edits. Concurrent edits to separate items merge. Related entries, including the payments for one bill, stay together. If both copies change the same item differently, an editor chooses which conflicting values to keep in **Share**. Review conflicts before relying on available cash.

To inspect an older version, choose **Import a copy** and select its MirvaSync JSON file. This creates an independent account. Restoring a whole backup disconnects the household. Disconnecting or erasing a device leaves the files in the drive and other members' copies intact. Revoke access in the drive.

## Verification

Run `npm test`, `npm run build:web` and `node tests/household.cjs`. The browser test isolates device databases and substitutes a browser-private directory for the picker. External requests are blocked. It tests file exchange, persistence and roles without a real provider account. Before release, verify delivery in both directions using two authorized accounts on each provider and real target devices, including offline recovery and revoked access.
