以后如何发布新版本



例如从 0.1.0 升级到 0.1.1：



```bash

npm version patch --no-git-tag-version

git add package.json package-lock.json

git commit -m "chore: 发布 v0.1.1 版本"

git push origin main

```



然后在 GitHub Actions 页面运行工作流即可。

