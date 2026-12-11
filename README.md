# 꾸러미 kkurumi

I would like to offer my sincere apologies regarding this app. This is a test application that utilizes Manus AI. To prevent excessive AI usage, I have designed it to limit the number of image generations and instead encourage users to describe their ideas through text to produce results.

While this is intended as an AI-powered tool for creative projects, I personally harbor some reservations about AI—so I wanted to create a chat-based experience that encourages creators to think critically and develop their own ideas. Ultimately, I believe that the act of human creation is what truly matters.

You can find details about the features within the app or on the website. Please note that the interface has not yet been fully translated into English or Japanese, so some parts may still appear in Korean. If you encounter any bugs, I would greatly appreciate it if you could let me know!

It’s completely free—I have no intention of charging for it, haha! Thank you for taking the time to read this.

## Development (manus)

React / Express / tRPC / Drizzle starter, adapted from the Sandbox web-db-user template.

- `pnpm dev`: development server; honors `PORT` (default 3000).
- `pnpm build` / `pnpm start`: build and serve `dist/index.js` and `dist/public/`.
- `pnpm db:migrate`: apply checked-in migrations. `pnpm db:push`: generate and apply new schema changes.
- `pnpm check` / `pnpm test`: types and application tests.

Start with the Webdev skill's default-template guide. Platform login, storage, payments and service contracts live in its shared references; read the relevant capability before extending its helper.

`server/_core/publicConfig.ts` exposes only named public runtime values. Private keys stay server-side. The platform serves managed `/manus-storage/` assets; the application does not register a second proxy.

Platform configuration is readable and editable through `webdev.config`. Default settings are initial values, not enforced constraints. The agent may modify the files, commands and configuration or follow the flexible guide for another stack.

## Link and app

https://kkurumi-ifkceltk.manus.space/

(manus It is difficult to change the links in the free version.)
+ In other words, it uses the exact same link as the kkurumi!

To install it as an app, you can use the "Install page as an app" option in Chrome (I'm not sure about other browsers).

((Since the language patch has not been properly applied, please write in Korean for the time being. I apologize.))
