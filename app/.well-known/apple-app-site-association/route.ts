// Apple fetches this without a filename extension or redirects. Only redemption
// links open the installed iOS app; the same URL remains a working web fallback.
// The web credentials association lets the iOS app receive OneDrive OAuth
// callback URLs for its configured https://www.freereader.io/reader/audiobooks
// redirect URI through ASWebAuthenticationSession.
export function GET() {
  const apps = ["5NN9SZ8QQK.com.prismapplab.freereader", "5NN9SZ8QQK.com.prismapplab.freereader.simulator"];
  return Response.json({
    applinks: {
      details: [{
        appIDs: apps,
        components: [{ "/": "/reader/audiobooks", "?": { redeem: "*" } }],
      }],
    },
    webcredentials: { apps },
  }, { headers: { "Cache-Control": "public, max-age=3600", "Content-Type": "application/json" } });
}
