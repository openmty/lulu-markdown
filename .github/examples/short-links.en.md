# Caching short links

A request for `/s/atlas` checks **Redis** first. We only query the database on a cache miss.

```mermaid
flowchart LR
    A(Open link) --> B{Cache hit?}
    B -->|Yes| C(Return 302)
    B -->|No| D(Query DB)
    D --> E(Fill cache)
    E --> C
```

## Resolve the destination

```typescript
async function resolveLink(code: string) {
  const cached = await redis.get(code)
  if (cached) return cached

  const url = await links.findUrl(code)
  if (url) await redis.set(code, url, { EX: 300 })
  return url
}
```

## Measure the hit rate

The **hit rate** tells us how many requests skip the database. Here are three hours of sample traffic.

| Time | Hits | Misses | Hit rate |
| :--- | ---: | ---: | ---: |
| 09:00 – 10:00 | 8,400 | 1,600 | 84% |
| 10:00 – 11:00 | 9,200 | 800 | 92% |
| 11:00 – 12:00 | 9,600 | 400 | 96% |

$$
H = \frac{N_{\mathrm{hit}}}{N_{\mathrm{hit}} + N_{\mathrm{miss}}} \times 100\%
$$

Of 30,000 requests, 27,200 hit the cache. The overall hit rate was **90.67%**.

## Before launch

- [x] Return cached URLs immediately
- [x] Cache valid destinations for five minutes after a miss
- [ ] Invalidate the cached value when a link changes
- [ ] Return `404` for unknown links
