#pragma once

#include <algorithm>
#include <atomic>
#include <thread>
#include <vector>

namespace crtdisplaykit::detail {

/// Calls `body(i)` for every `i` in `0..<count` on up to one thread per processor. The calls must be independent;
/// `body` must not throw.
template <class Body>
void parallelFor(int count, const Body& body) {
    if (count <= 0) {
        return;
    }
    int threads = static_cast<int>(std::min<unsigned>(std::max(1u, std::thread::hardware_concurrency()),
                                                      static_cast<unsigned>(count)));
    if (threads == 1) {
        for (int i = 0; i < count; ++i) {
            body(i);
        }
        return;
    }
    std::atomic<int> next{0};
    auto work = [&] {
        for (int i = next.fetch_add(1); i < count; i = next.fetch_add(1)) {
            body(i);
        }
    };
    std::vector<std::thread> workers;
    workers.reserve(static_cast<std::size_t>(threads - 1));
    for (int t = 1; t < threads; ++t) {
        workers.emplace_back(work);
    }
    work();
    for (std::thread& worker : workers) {
        worker.join();
    }
}

} // namespace crtdisplaykit::detail
