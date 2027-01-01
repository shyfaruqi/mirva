# Test Mirva household sign-in

Use the Windows release executable from the tested GitHub Actions build or a registered native mobile build. The Store version and browser preview do not contain this test configuration. Keep the existing [manual folder option](HOUSEHOLD.md) for users who prefer it. There is no Mirva account service or developer-operated budget server.

## Register Mirva once as the developer

### OneDrive for personal accounts

1. Sign in to [Microsoft Entra](https://entra.microsoft.com/) with an account allowed to create app registrations in your directory. Open **App registrations → New registration**. Name it **Mirva** and select **Personal Microsoft accounts only**. This test uses the consumers authority. [Registration guide](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)
2. Under **Authentication → Add a platform → Mobile and desktop applications**, add `http://localhost` for Windows. Mirva uses a random local port, authorization code and PKCE. Do not configure a web or SPA redirect. [Loopback redirects](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url)
3. For native iPhone or Android builds add the custom mobile/desktop redirect `app.mirva://oauth`. If your portal uses the manifest editor, the URI belongs in the public client redirect list. Keep the localhost entry.
4. Under **API permissions → Add a permission → Microsoft Graph → Delegated permissions**, add `Files.ReadWrite` and `offline_access`. Remove unused default permissions such as User.Read if appropriate. No application permissions or client secret are needed. [OneDrive sharing permissions](https://learn.microsoft.com/en-us/graph/api/driveitem-invite?view=graph-rest-1.0)
5. Copy the **Application (client) ID** from Overview. Do not use the object or tenant ID.

### Google Drive for private testers

1. Create a project named **Mirva** in [Google Cloud](https://console.cloud.google.com/) and [enable Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) for that project.
2. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), set the app name, support email and developer contact. Use **External**, keep publishing status **Testing**, and add every participating Google account under **Audience → Test users**.
3. Under **Data Access → Add or remove scopes**, choose `https://www.googleapis.com/auth/drive`. This restricted scope can read, change and delete Drive files. Use dedicated test accounts with fictional data. Mirva uses it to discover folders, read and write revision files created by different users, and issue invitations. Per-file permission does not automatically grant access to every new revision created by another user. If this permission is unacceptable, stay with manual folders. [Scope rules](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
4. Under **Clients → Create client**, choose **Desktop app** and name it **Mirva Windows**. Download the client JSON now. Keep it outside the repository and do not paste its contents into chat. Windows uses an ephemeral loopback port with PKCE. [Installed app flow](https://developers.google.com/identity/protocols/oauth2/native-app)
5. Google external testing refresh tokens can [expire after seven days](https://developers.google.com/identity/protocols/oauth2). Use **Sign in again** if needed. Do not release the private test registration. Resolve restricted-scope eligibility, verification, consent and privacy disclosures before distributing a public Google integration.

## Configure the Windows test build

Use the unpackaged mirva.exe in the Windows artifact. Run the following from the project directory in PowerShell with your real client ID and local download path. Either parameter can be omitted to test one provider.

```powershell
.\packaging\configure-drive.ps1 -MicrosoftClientId 'YOUR-APPLICATION-ID' -GoogleDesktopFile 'C:\path\to\client_secret_download.json'
```

Alternatively create the folder `%LOCALAPPDATA%\app.mirva.desktop` in File Explorer. Save the Microsoft application ID as plain text in `microsoft-client-id.txt` and copy the downloaded Google Desktop client JSON there as `google-desktop.json`. These are developer test settings for the current Windows profile. Mirva reads them at sign-in. Desktop client configuration is local plaintext. Refresh tokens are separately protected by Windows for the current user. Keep all registration files out of shared folders. Sign in with the system browser.

For the private test each Windows profile needs local registration configuration. Before public distribution configure the registered installed clients as part of release builds so end users only sign in. Never distribute a web/server secret.

## Native phones

Use the same Microsoft app and Google Cloud project for each platform. Native sign-in requires a new build, not Expo Go. Set only these public build variables in an ignored `.env.local` file or your private build environment.

- **Microsoft on both phones** — `EXPO_PUBLIC_MICROSOFT_ID` is the application ID above.
- **Google on iPhone** — create an iOS OAuth client for the build’s exact bundle ID (normally `app.mirva`, different for a separately signed preview). Set `EXPO_PUBLIC_GOOGLE_IOS_ID` to its full client ID. The config plugin adds the reversed URL scheme automatically. Rebuild after any change.
- **Google on Android** — create an Android OAuth client using package `app.mirva` and the SHA-1 fingerprint of the certificate signing the actual test APK. Register separate fingerprints for different signers. Set `EXPO_PUBLIC_GOOGLE_ANDROID=1` for that build. Use a device with Google Play services. [Expo Google sign-in](https://docs.expo.dev/guides/google-authentication/)

## Two-person acceptance test

1. Begin with a separate test plan outside demo mode. Never share a real budget until the intended account and folder have been confirmed. Record a fictional balance of $1,234.
2. Open **Share → OneDrive** or **Google Drive**, review the scope and sign in. Select **Create household** once. This copies that account and its history to a new private Mirva Household folder in the selected drive. Drive revisions contain readable JSON. No other local plans are included.
3. Enter a second tester’s email. Choose **Can view** or **Can edit**, review the exact address and then send. The provider sends an email. Have the recipient open it and accept with their own account on the same provider.
4. In a second Windows profile or native phone app, open Share, select the same provider and sign in. Choose the listed household or paste the provider folder URL into **Invited by family?** and select **Find household → Join household**. For OneDrive use a 1drv.ms or onedrive.live.com folder link, not a mail tracking redirect. Shared OneDrive folders may need that link once. For Google use a drive.google.com/drive/folders link. Joining adds a separate plan on the recipient device.
5. Confirm the same amount. Edit checking to $1,250 from an editor. Leave both apps open for 15 seconds or use **Check now**. Verify the second device sees $1,250, check off a bill there and confirm it appears on the first. Restart both apps and test again. A viewer should only receive changes.
6. Test editing offline, reconnecting, and changing the same bill on both devices. Resolve any conflict before continuing. Disconnecting stops sync and retains the device copy. Revoke access and delete test folders separately in the provider. Changing a role may require **Sign in again**. Repeat for the other provider after disconnecting. The two providers are independent.
