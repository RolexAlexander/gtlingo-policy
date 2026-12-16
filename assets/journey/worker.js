// Fetches and decodes key frames away from the page thread. Compressed files stay in memory,
// so going back to an earlier scene never touches the network again.
const files = new Map()
const file = url => {
  let f = files.get(url)
  if (!f) {
    f = fetch(url).then(r => { if (!r.ok) throw Error(r.status); return r.blob() })
    f.catch(() => files.delete(url))
    files.set(url, f)
  }
  return f
}
// One shot's depth and motion grids, stored as differences between neighbours
async function shot(base, n, [GW, GH]) {
  const options = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }
  const [raw, atlas] = await Promise.all([
    file(base + '.bin').then(b => new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
    file(base + '.avif').then(b => createImageBitmap(b, options))
  ])
  files.delete(base + '.bin')
  const d = new Uint8Array(raw), size = n * GW * GH, front = new Uint8Array(size * 4), rear = new Uint8Array(size * 4)
  const unpack = (to, c, from) => {
    for (let k = 0, i = from * size, last = 0; k < size; k++, i++) to[k * 4 + c] = last = k % GW ? (last + d[i]) & 255 : d[i]
  }
  for (let c = 0; c < 4; c++) unpack(front, c, c)
  unpack(rear, 0, 4); unpack(rear, 1, 5); unpack(rear, 3, 6)
  for (let k = 2; k < rear.length; k += 4) rear[k] = front[k]
  return { front, rear, atlas }
}
onmessage = async ({ data: { url, keep, id, n, grid } }) => {
  if (id) {
    try {
      const s = await shot(url, n, grid)
      postMessage({ id, ...s }, [s.front.buffer, s.rear.buffer, s.atlas])
    } catch (e) { postMessage({ id, failed: true }) }
    return
  }
  try {
    const blob = await file(url)
    if (keep) return postMessage({ url, keep })
    const image = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    postMessage({ url, image }, [image])
  } catch (e) {
    postMessage({ url, keep, failed: true })
  }
}
