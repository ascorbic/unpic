---
"unpic": patch
---

fix(wsrv): keep `https://` in the `url` parameter so HTTPS-only origins load,
and report protocol-less sources as `http://`, which is what wsrv.nl fetches
them with
