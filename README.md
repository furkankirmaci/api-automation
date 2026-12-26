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

`Ctrl+C` in the terminal stops it. Next time you only need `npm start`. To get a newer version, run `git pull` and `npm install` first.

## Try it with the example

You need no API of your own for this. The app is running from `npm start`. Now:

1. Open a second terminal in the same folder and run `npm run demo`. This starts a small API at http://localhost:5000.
2. In the app, click **Try the example**, then **Import 10 requests**.
3. Click **+** next to **Login**, **Get All Users**, **Create User** and **Health Check**. They appear under **Run** on the right.
4. Press **Run all**. All four turn green, and **Token set** appears at the top: the login gave a token, and the app used it for the rest.
5. Click **Create User** in the run. In the middle you see its response. **Sent** shows exactly what went out, with the token.

Press **Run all** again and **Create User** fails with `409`, because that user exists now. That is what a failure looks like. **Response** says why.

## Use your own collection

### 1. Export it from Postman

In Postman, open the menu of your collection, choose **Export** and take **Collection v2.1**. You get a `.json` file. Environments are separate files in Postman and cannot be imported, so note the values that you need, such as the address of your API.

### 2. Import it

Drop the file on the page, or click **Import**. Choose the folders that you want. The app tells you if something in the collection will not work, such as scripts or file uploads.

One collection is open at a time. Importing another one replaces it, so **Export** first if you changed something.

### 3. Fill in the variables

Click **Variables** at the top. A dot on the button means that a value is missing. A typical list:

| Name | Value |
|---|---|
| `baseUrl` | `https://test.example.com` |
| `userId` | `42` |
| `authToken` | leave it empty, the login fills it |

Use a variable anywhere as `{{baseUrl}}`: in the URL, in headers and in the body.

### 4. Send one request

Choose a request on the left. You can search by name, method, address or folder.

| Part | What you do there |
|---|---|
| **Address** | Choose the method and edit the URL. If you paste a URL with `?page=1&limit=10`, the values move to **Query** |
| **Query** | One row for each value. Untick a row to leave it out. Parts of the path such as `/users/:id` get their value here too |
| **Headers** | Add or untick headers. **Send the login** decides if the token and the cookies go along |
| **Body** | JSON, text or a form. **Format** tidies up JSON |

Press **Send**. Then look at the answer below:

| Tab | What it shows |
|---|---|
| **Response** | Status, time, size and content. Pictures are shown, and other files can be saved |
| **Headers** | The headers of the answer |
| **Sent** | What really went out, with all variables filled in, and any redirects |
| **Log** | Everything you sent since you opened the page, up to the last 200 requests |

### 5. Build a run

Click **+** next to a request, or next to a folder to add all of it. **Add to run** beside **Send** does the same. You can add a request more than once, for example to check a list before and after a change.

Then put them in order by dragging, or with the arrows. A good order is:

1. the login
2. requests that read or create something
3. requests that change or delete it
4. the logout, at the very end

Two settings are at the bottom:

- **Pause between requests**, up to 5 seconds, if your API needs time or limits how often you may call it
- **Stop at the first failure**, if the later requests make no sense without the earlier ones

### 6. Run it and read the outcome

Press **Run all**. The bar fills up in green and red, with the numbers below: *3 passed, 1 failed, 0 not run*. Click a failed request to see its answer. Fix it right there, press **Send** to try it alone, and run all again. **Stop** ends a run early.

### 7. Share or save

- **Log → Copy log** or **Export** gives you a text with every request and answer, for a colleague or a bug report. Passwords and tokens are hidden.
- **Export** at the top saves the collection with your changes. Postman can open it.

Your collection, the variables and the run are still there when you come back. The log and the tokens are not, so run the login again.

## Start without a collection

Click **Start empty**. Give the request a name and a URL, for example `https://api.example.com/users`, and press **Send**. The **+** beside the search adds another request. **Export** turns them into a Postman collection.

## How logins work

| Your API uses | What to do |
|---|---|
| A login request that returns a token | Nothing. Send it first, and the token goes along with the next requests to the same server |
| Cookies | Nothing. They are kept and sent like in a browser |
| A fixed token | Add the header `Authorization` with `Bearer your-token` |
| User name and password (Basic) | Add the header `Authorization` with `Basic name:password`. The app encodes it |
| An API key | Add the header that your API expects, such as `X-API-Key` |
| A login on another server | Send it first, then write `Bearer {{authToken}}` into the header `Authorization` of the other requests |

Bearer, Basic and API key logins from your Postman collection are taken over by themselves. To log in as somebody else, send the other login, or start fresh with **Variables → Clear tokens and cookies**.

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
