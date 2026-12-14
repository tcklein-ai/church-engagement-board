const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchWithRateLimitRetry(url, options = {}, maxRetries = 3) {
  let attempt = 0;
  while (true) {
    const response = await fetch(url, options);
    if (response.status !== 429 || attempt >= maxRetries) {
      return response;
    }

    const retryAfterHeader = response.headers.get('retry-after');
    const retrySeconds = retryAfterHeader ? Number(retryAfterHeader) : 2 * (attempt + 1);
    const delayMs = Number.isFinite(retrySeconds) && retrySeconds > 0 ? retrySeconds * 1000 : 2000;
    attempt++;
    await sleep(delayMs);
  }
}

export async function fetchAllPcoPages(initialUrl, authHeader) {
  const allData = [];
  const allIncluded = [];
  let nextUrl = initialUrl;

  while (nextUrl) {
    const response = await fetchWithRateLimitRetry(nextUrl, {
      headers: { Authorization: authHeader },
    });

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        errorText: await response.text().catch(() => ''),
        data: allData,
        included: allIncluded,
      };
    }

    const page = await response.json();
    if (Array.isArray(page.data)) {
      allData.push(...page.data);
    }
    if (Array.isArray(page.included)) {
      allIncluded.push(...page.included);
    }

    nextUrl = page.links?.next || null;
  }

  return {
    ok: true,
    status: 200,
    data: allData,
    included: allIncluded,
  };
}

export async function mapWithConcurrency(items, concurrencyLimit, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }

  const workerCount = Math.min(concurrencyLimit, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
