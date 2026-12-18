# Dropbox and Microsoft OneDrive / SharePoint Setup

Manual configuration required for the FreeReader Dropbox and Microsoft OneDrive imports.

## 1. Dropbox Developer Console

1. Create a new Dropbox app for the web **Chooser**.
2. In **Settings → Chooser, Saver, and Embedder domains** (Chooser/Saver domains), add only the production hostname(s), with no scheme, path, or wildcard:
   - `www.freereader.io`
   - `freereader.io` (optional, to cover the apex/subdomains)
   - `localhost` (development only)
   Do not put `https://`, `/reader/audiobooks`, or an OAuth callback URL here. The **OAuth 2 Redirect URIs** setting is unrelated to Chooser and can be left empty.
3. Copy the **App key** from the Credentials section.
4. No app secret, OAuth redirect URL, persistent scopes, or production approval are required for Chooser.
5. Leave OAuth-only options disabled/off:
   - **Multi-Workspace OAuth**: turn off (irrelevant; FreeReader does not implement Dropbox OAuth or store Dropbox account tokens).
   - **Allow public clients**: leave off (FreeReader does not use Dropbox authorization code/PKCE or implicit OAuth flows).
6. Leave every **Individual**, **OpenID**, and **Team** scope unchecked. The Chooser does not use Dropbox OAuth scopes; users grant FreeReader access only to the specific files they select.
7. Set the backend environment variable:
   ```bash
   DROPBOX_APP_KEY=<your-dropbox-app-key>
   ```

## 2. Microsoft Entra admin center

1. Create an **App registration**.
2. Set supported account types to:
   **Accounts in any organizational directory (Any Microsoft Entra ID tenant - Multitenant) and personal Microsoft accounts (e.g. Skype, Xbox)**.
3. Under **Authentication**, add a **Single-page application** platform with redirect URIs:
   - `https://www.freereader.io/reader/audiobooks`
   - `http://localhost:3000/reader/audiobooks` (development)
   - Enable **Access tokens** and **ID tokens** if shown. No client secret is needed.
4. Under **API permissions**, add delegated permissions only:
   - Microsoft Graph: **`Files.Read`**
   - SharePoint: **`MyFiles.Read`**
   - Remove or avoid write, delete, application-level, `Files.ReadWrite`, `Sites.ReadWrite`, and unnecessary `User.Read` permissions.
5. Organizational tenants may require administrator consent for Graph/SharePoint read access. Publisher verification is not required for these delegated read-only permissions or the File Picker itself, but customer admin-consent policies may require a verified publisher; verification is recommended for broad multi-tenant deployment.
6. Copy the **Application (client) ID** and set the backend environment variable:
   ```bash
   ONEDRIVE_CLIENT_ID=<your-entra-app-client-id>
   ```
7. Keep the existing backend encryption key configured:
   ```bash
   FREEREADER_LMS_TOKEN_KEY=<existing-fernet-key>
   ```

## 3. Deploy order

1. Deploy `koko-backend-gold` with migration **`20261217_0056`** and the `DROPBOX_APP_KEY` / `ONEDRIVE_CLIENT_ID` variables.
2. Deploy the frontend (`@azure/msal-browser` dependency included). No new frontend `NEXT_PUBLIC_*` variables are required.

## 4. Verification checklist

After configuring and deploying:

1. Sign in to FreeReader and open **Add content** or the library import grid.
2. Verify **Dropbox** and **OneDrive** cards appear alongside Google Drive.
3. Test Dropbox:
   - Single-file and multiple-file imports.
   - Folder navigation and cancellation.
   - Unsupported format and oversized file handling.
   - Partial import failure behavior.
4. Test Microsoft OneDrive:
   - Personal account connect, picker, and import.
   - Work or school account connect, picker, and import.
   - Organizational consent, cancellation, blocked-popup, and failed-import states.
   - Single-file and multiple-file imports.
5. Test desktop and mobile browser layouts.
6. Verify no access tokens appear in browser logs, API responses, or application logs, and imported documents appear under **Dropbox** or **Microsoft OneDrive** library folders.
