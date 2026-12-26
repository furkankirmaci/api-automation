# API Automation

Run Postman collections on your own computer. Import a collection, send its requests one by one, or line them up and run them all. Login tokens carry over from one request to the next.

![The app after a run: requests on the left, the request and its response in the middle, the run on the right](docs/screenshot.png)

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm start
```

The app opens at http://127.0.0.1:4173. Set `PORT` to use another port.

To try it without an API of your own, start the demo API in a second terminal and choose **Try the example** in the app:

```bash
npm run demo
```

## What you can do

- **Import** a Postman collection (v2.0 or v2.1) with the button or by dropping the file, and choose the folders you want
- **Edit** the method, URL, query, headers and body of each request. Edits are kept in your browser
- **Send** a request and read the response, its headers, and exactly what was sent
- **Run** requests in sequence: drag to reorder, set a pause, stop at the first failure, run again
- **Use variables** such as `{{baseUrl}}` in URLs, headers and bodies
- **Fill in** path variables such as `/users/:id`
- **Export** the edited collection back to Postman, or the log as text. Scripts, descriptions, examples and files that the app does not use are kept in the export

A request passes when its status is below 400.

## Logins

Put the login request first. The app then does the rest:

- A `token`, `access_token` or `accessToken` in a JSON response is sent as `Authorization: Bearer …` with the next requests to the same server
- An `XSRF-TOKEN` header or cookie is sent as `X-XSRF-TOKEN` to the same server
- Cookies are kept and sent back to their own server
- For a Basic login, write `Basic name:password` as the `Authorization` header. It is encoded when it is sent. Basic logins from Postman are read this way
- An empty `{{authToken}}` or `{{xsrf_token}}` variable is filled with the token of the server, or else with the newest one. Use it when one server gives the token for another

An `Authorization` header that you set yourself is never replaced. To test a request without a login, turn off **Send the login** under its **Headers**: then neither the token nor the cookies are sent. Requests set to No Auth in Postman start that way. Tokens are forgotten when you reload the page.

## Good to know

- TLS certificates are not checked unless you turn that on under **Variables**. This suits test servers with their own certificate
- A request is given up after 30 seconds
- The exported or copied log hides passwords, tokens and cookies that it recognizes by their names. Look through it before you share it
- The app works in one browser tab at a time
- Your collection, including any passwords in it, is stored in your browser. **Remove** deletes it
- Pictures in a response are shown, and other files can be saved
- Not supported: running Postman scripts, file uploads, and logins other than bearer token, Basic and API key. The app tells you when a collection uses them

## Troubleshooting

- **401 or 403**: run the login first, and check that no logout comes before the request. A login that needs a cookie from an earlier request, and is set to No Auth in Postman, needs **Send the login** turned on
- **"The URL has no server"**: give `baseUrl` a value under **Variables**
- **"Is the server running?"**: the app reached no server at that address

## Development

```bash
npm run dev     # reloads when you change the code
npm run check   # types
npm test
```

The interface is React and TypeScript in `src/`. A small Node server in `server/` sends the requests, because a browser may not call most APIs directly. It accepts connections from your own computer only.

The first version, written in Python, is in `legacy/`.

## License

This tool is provided as-is for general API testing and automation. Use at your own risk.
