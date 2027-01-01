# Household sync

For direct provider sign-in, see [Drive testing](DRIVE-TESTING.md). The following instructions cover the manual folder option.

Mirva reads and writes files in a folder you choose. The drive app signs you in, transfers files and enforces permissions. Mirva does not collect credentials or maintain an account directory. One household uses one folder. No application registration or sign-in inside Mirva is required. Always check the selected folder in the system picker.

## Set up the first device

1. Sign in to OneDrive or Google Drive for desktop. Create a dedicated empty folder for the household under the drive and keep it available offline. For a test without uploads, choose an empty folder outside any synced drive.
2. In Mirva choose the checking account to share. Open **Share plan → Choose folder**. Select the empty folder, check the account and folder names and confirm **Start sharing this account**.
3. On Windows select **Share folder**. Mirva asks the installed drive client to open its invitation dialog on the connected folder. Choose recipients there. No app registration is needed. If you connected with the old picker, use **Reconnect folder** once. Windows shell extensions vary by provider version and language. If the command is unavailable, use **Send a folder link** instead. On phones paste a provider sharing link to send just the URL through the system share sheet.
4. Share that folder with named family members using the drive's own sharing controls. Give editors write access and viewers read access. Avoid public links. Revisions are plain JSON and include balances, income, debts, bills, savings and history for that one account. Anyone who can read the folder can keep a copy.

## Join on another device

1. Accept the invitation using your own account on the same provider. Add a shortcut to My files in OneDrive or My Drive in Google Drive if needed.
2. On the other device, open **Share plan → Choose folder** and select the same folder. Check the budget name, then select **Join household**. If Mirva reports an empty folder, cancel and wait for the drive to sync before trying again. Mirva adds a separate checking account. Personal accounts and notification preferences remain on the device.
3. Set read or write access in the drive. Mirva checks access when connecting by creating and removing a temporary empty file. Reconnect after permissions change. A drive that allows local edits and rejects them later may appear writable. Check the drive’s own sync status. Provider restrictions may prevent a read-only folder from appearing in the device picker.

Windows requires a folder visible in File Explorer. iCloud Drive is also usable when iCloud for Windows exposes the shared folder. Mobile access depends on the drive app providing a readable directory to the system folder picker, with file creation for editors. Some providers only offer individual files. In that case use **Export this plan** and **Import a copy** for manual exchange. Reconnect if the OS expires access. Browser support requires a secure context and directory picker support.

## Updates and recovery

Mirva saves the plan locally, checks the folder after edits, on foreground and every 15 seconds while active. **Folder checked** confirms local access only. Cloud delivery depends on the provider. Local changes wait when the directory is unavailable. **Reconnect folder** verifies the original household.

Each shared revision contains a snapshot and references earlier revisions. Keep these files together and do not rename or prune them. Revision storage grows with edits. Concurrent edits to separate items merge. Related entries, including the payments for one bill, stay together. If both copies change the same item differently, an editor chooses which conflicting values to keep in **Share**. Review conflicts before relying on available cash.

To inspect an older version, choose **Import a copy** and select its MirvaSync JSON file. This creates an independent account. Restoring a whole backup disconnects the household. Disconnecting or erasing a device leaves the files in the drive and other members' copies intact. Revoke access in the drive.

## Verification

Run `npm test`, `npm run build:web` and `node tests/household.cjs`. The browser test isolates device databases and substitutes a browser-private directory for the picker. External requests are blocked. It tests file exchange, persistence and roles without a real provider account. Before release, verify delivery in both directions using two authorized accounts on each provider and real target devices, including offline recovery and revoked access.
