# API Automation

**Run your whole Postman collection with one click, on your own computer.**

Import your collection, put the requests in order and press **Run all**. The app logs in for you, sends each request, and shows what passed and what failed. No Postman and no account needed.

![The app after a run: requests on the left, the request and its response in the middle, the run on the right](docs/screenshot.png)

## Install

Install [Node.js](https://nodejs.org) 20 or newer, then run:

```bash
git clone https://github.com/furkankirmaci/api-automation.git
cd api-automation
npm install
npm start
```

Your browser opens the app at http://127.0.0.1:4173.

**Just want to look around?** Run `npm run demo` in a second terminal and click **Try the example**. You get a small demo API with ten requests.

## Use it

1. **Import** your collection: drop the file that you exported from Postman on the page.
2. **Set the address** of your API under **Variables**, usually `baseUrl`.
3. **Build the run:** click **+** next to each request you want. Put the login first.
4. **Press Run all.** Green passed, red failed. Click a request to see what was sent and what came back.

You can also change any request and send it alone. **Export** saves your changes as a Postman collection.

## Why use it

- **Log in once.** Tokens and cookies from the login go along with the requests that follow, to the same server only.
- **Find the failure fast.** Stop at the first error, fix the request, and run again.
- **Share results safely.** Passwords and tokens are hidden when you copy or export the log.
- **Keep it private.** Your collection stays in your browser, and requests go straight from your computer to your API.

## Before you rely on it

- A request passes when its status is below 400. Test scripts from Postman are not run.
- File uploads and OAuth logins are not supported. The app warns you when a collection uses them.
- TLS certificates are not checked unless you turn that on under **Variables**.
- Passwords in your collection are stored in your browser. **Remove** deletes them.

## Help

<details>
<summary>I get 401 or 403</summary>

Run the login first, and check that no logout comes before the request. If the login itself needs a cookie from an earlier request, open its **Headers** and turn on **Send the login**.
</details>

<details>
<summary>It says "The URL has no server" or "Is the server running?"</summary>

For the first, give `baseUrl` a value under **Variables**. For the second, check the address: no server answered there.
</details>

<details>
<summary>How do I test a request without a login?</summary>

Open its **Headers** and turn off **Send the login**. Then neither the token nor the cookies are sent. Requests set to No Auth in Postman start that way.
</details>

<details>
<summary>How do I use a user name and password (Basic)?</summary>

Add the header `Authorization` with the value `Basic name:password`. The app encodes it for you. Basic logins in your collection are read automatically.
</details>

<details>
<summary>Which tokens does the app find by itself?</summary>

- `token`, `access_token` or `accessToken` in a JSON response. It is sent as `Authorization: Bearer …`
- `XSRF-TOKEN` in a header or cookie. It is sent as `X-XSRF-TOKEN`

An `Authorization` header that you set yourself is never replaced. To use a token on another server, write `{{authToken}}` or `{{xsrf_token}}` where you need it and leave the variable empty. Tokens are forgotten when you reload the page.
</details>

<details>
<summary>What else should I know?</summary>

- Collections in the Postman formats v2.0 and v2.1 work. Scripts and examples in them are kept when you export
- A request is given up after 30 seconds
- The app works in one browser tab at a time
- The log hides secrets that it recognizes by their names, so look through it before you share it
- To use another port, set the `PORT` environment variable
</details>

## For developers

`npm run dev` reloads the app when you change the code, `npm run check` checks the types, and `npm test` runs the tests.

The interface in `src/` is React and TypeScript. The small Node server in `server/` sends the requests, because browsers may not call most APIs directly. It accepts connections from your own computer only. The first version, in Python, is in `legacy/`.

## Questions and ideas

Something does not work, or you miss a feature? [Open an issue](https://github.com/furkankirmaci/api-automation/issues) and describe what you tried. Please leave out passwords and tokens.

## License

[MIT](LICENSE)
