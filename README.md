# API Automation

Test an API with the Postman collection you already have, on your own computer. Import the file, line up its requests, and run them in one go. The app logs in once and uses that login for the requests that follow.

You do not need Postman or an account. Requests go straight from your computer to your API.

![The app after a run: requests on the left, the request and its response in the middle, the run on the right](docs/screenshot.png)

## Start

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/furkankirmaci/api-automation.git
cd api-automation
npm install
npm start
```

The app opens at http://127.0.0.1:4173. To use another port, set the `PORT` environment variable.

**No API at hand?** Run `npm run demo` in a second terminal, then choose **Try the example** in the app.

## Your first run

1. Drop your Postman collection (v2.0 or v2.1) on the page and choose the folders you want.
2. Open **Variables** and check the values, such as `baseUrl`.
3. Add requests to the run, with the login first. Drag them into the order you need.
4. Run them. A request passes when its status is below 400.

Click any request to change it, send it alone, or see exactly what was sent and what came back.

## What it does

| | |
|---|---|
| **Runs** | Set a pause between requests, stop at the first failure, run again |
| **Editing** | Method, URL, path and query values, headers and body, with variables such as `{{baseUrl}}` |
| **Export** | Save the edited collection for Postman. What the app does not use, such as scripts and examples, stays in the file |
| **Log** | Copy or export a run as text, with passwords and tokens hidden |

## How logins work

After a login request, the app adds what it received to the next requests **to the same server**:

| The server gives | The app sends |
|---|---|
| `token`, `access_token` or `accessToken` in a JSON response | `Authorization: Bearer …` |
| `XSRF-TOKEN` as a header or cookie | `X-XSRF-TOKEN` |
| Cookies | The same cookies |

- **Your own header wins.** An `Authorization` header that you set is never replaced.
- **Basic login:** write `Basic name:password` as the `Authorization` header. The app encodes it when it sends the request.
- **Test without a login:** turn off **Send the login** under the **Headers** of a request. Requests set to No Auth in Postman start that way.
- **Token for another server:** put `{{authToken}}` or `{{xsrf_token}}` where you need it, and leave the variable empty. The app fills it in.

## Your data

- The collection and your edits are stored in your browser, including any passwords in them. **Remove** deletes them.
- Tokens are not stored. They are gone when you reload the page.
- The log hides secrets that it recognizes by their names. Look through it before you share it.
- **TLS certificates are not checked** unless you turn that on under **Variables**. This helps with test servers that have their own certificate.
- The app accepts connections from your own computer only.

## Limits

- Postman scripts are not run, so their tests are not checked either.
- Files cannot be uploaded.
- Logins other than bearer token, Basic and API key are not supported.
- A request is given up after 30 seconds.
- The app works in one browser tab at a time.

The app tells you when a collection uses something that it does not support.

## If something fails

| You see | Try this |
|---|---|
| 401 or 403 | Run the login first, and check that no logout comes before the request. If the login itself needs an earlier cookie, turn on **Send the login** for it |
| "The URL has no server" | Give `baseUrl` a value under **Variables** |
| "Is the server running?" | Check the address. No server answered there |

## Development

```bash
npm run dev     # reloads when you change the code
npm run check   # checks the types
npm test
```

The interface in `src/` is written in React and TypeScript. Browsers may not call most APIs directly, so a small Node server in `server/` sends the requests. The first version, written in Python, is in `legacy/`.

## License

This tool is provided as-is for general API testing and automation. Use at your own risk.
