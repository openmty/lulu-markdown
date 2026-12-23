# 短链接服务的缓存策略

用户访问 `/s/atlas` 时，服务先查 **Redis**。只有缓存未命中时，才需要查询数据库。

```mermaid
flowchart LR
    A(访问短链接) --> B{缓存命中？}
    B -->|是| C(返回 302)
    B -->|否| D(查询数据库)
    D --> E(回填缓存)
    E --> C
```

## 解析目标地址

```typescript
async function resolveLink(code: string) {
  const cached = await redis.get(code)
  if (cached) return cached

  const url = await links.findUrl(code)
  if (url) await redis.set(code, url, { EX: 300 })
  return url
}
```

## 如何衡量缓存效果

用 **命中率** 衡量有多少请求跳过了数据库查询。下表是同一批短链接在三个时段的示例数据。

| 时段 | 命中次数 | 未命中次数 | 命中率 |
| :--- | ---: | ---: | ---: |
| 09:00 – 10:00 | 8,400 | 1,600 | 84% |
| 10:00 – 11:00 | 9,200 | 800 | 92% |
| 11:00 – 12:00 | 9,600 | 400 | 96% |

$$
H = \frac{N_{\mathrm{hit}}}{N_{\mathrm{hit}} + N_{\mathrm{miss}}} \times 100\%
$$

三个时段共收到 30,000 次请求，其中 27,200 次命中缓存，总命中率约为 **90.67%**。

## 上线前检查

- [x] 缓存命中时直接返回目标地址
- [x] 未命中时查询数据库，并缓存有效地址 5 分钟
- [ ] 修改目标地址后，立即删除旧缓存
- [ ] 短链接不存在时返回 `404`
