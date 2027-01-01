#pragma once

// Freestanding WASM runtime helpers for the island page (allocator, trig, BGRA->RGBA output).
// Include after creature headers.

extern "C" unsigned char __heap_base;
namespace {
struct alignas(16) Block {
    size_t size;
    Block* next;
};
Block* freeList = nullptr;
uintptr_t top = 0;

double SinCore(double x) {
    const double z = x * x;
    return x * (1.0 + z * (-1.0 / 6 + z * (1.0 / 120 + z * (-1.0 / 5040 + z * (1.0 / 362880 + z * (-1.0 / 39916800 + z * (1.0 / 6227020800.0)))))));
}
double SinD(double x) {
    const double pi = 3.14159265358979323846;
    const double k = __builtin_floor(x / pi + 0.5);
    const double r = SinCore(x - k * pi);
    return (static_cast<long long>(k) & 1) ? -r : r;
}

std::vector<uint32_t> px;   // the picture

// premultiplied BGRA to plain RGBA, for a canvas
const uint32_t* Out() {
    for (uint32_t& p : px) {
        const uint32_t a = p >> 24;
        if (!a) {
            p = 0;
            continue;
        }
        const uint32_t r = std::min<uint32_t>(255, (((p >> 16) & 255) * 255 + a / 2) / a);
        const uint32_t g = std::min<uint32_t>(255, (((p >> 8) & 255) * 255 + a / 2) / a);
        const uint32_t b = std::min<uint32_t>(255, ((p & 255) * 255 + a / 2) / a);
        p = (a << 24) | (b << 16) | (g << 8) | r;
    }
    return px.data();
}
}  // namespace

extern "C" {
float sinf(float x) { return static_cast<float>(SinD(x)); }
float cosf(float x) { return static_cast<float>(SinD(static_cast<double>(x) + 1.57079632679489661923)); }
void* malloc(size_t n) {
    if (n > ~size_t{0} - sizeof(Block) - 16) __builtin_trap();
    n = (n + 15) & ~size_t{15};
    if (!n) n = 16;
    Block** best = nullptr;
    for (Block** b = &freeList; *b; b = &(*b)->next) {
        if ((*b)->size >= n && (!best || (*b)->size < (*best)->size)) {
            best = b;
            if ((*b)->size == n) break;
        }
    }
    if (best) {
        Block* k = *best;
        const size_t extra = k->size - n;
        if (extra >= sizeof(Block) + 64) {
            Block* rest = reinterpret_cast<Block*>(reinterpret_cast<unsigned char*>(k + 1) + n);
            rest->size = extra - sizeof(Block);
            rest->next = k->next;
            *best = rest;
            k->size = n;
        } else {
            *best = k->next;
        }
        return k + 1;
    }
    if (!top) top = (reinterpret_cast<uintptr_t>(&__heap_base) + 15) & ~uintptr_t{15};
    const size_t total = n + sizeof(Block);
    if (top > ~size_t{0} - total) __builtin_trap();
    Block* k = reinterpret_cast<Block*>(top);
    const size_t nextTop = top + total;
    const size_t have = __builtin_wasm_memory_size(0) * 65536;
    if (nextTop > have) {
        const size_t pages = (nextTop - have + 65535) / 65536 + 16;
        if (__builtin_wasm_memory_grow(0, pages) == static_cast<size_t>(-1)) __builtin_trap();
    }
    top = nextTop;
    k->size = n;
    return k + 1;
}
void* calloc(size_t count, size_t size) {
    if (size && count > (~size_t{0}) / size) __builtin_trap();
    const size_t total = count * size;
    void* p = malloc(total);
    if (p && total) __builtin_memset(p, 0, total);
    return p;
}
void free(void* p) {
    if (!p) return;
    Block* k = static_cast<Block*>(p) - 1;
    const auto endOf = [](Block* b) -> uintptr_t {
        return reinterpret_cast<uintptr_t>(b + 1) + b->size;
    };
    Block* prev = nullptr;
    Block* cur = freeList;
    while (cur && cur < k) {
        prev = cur;
        cur = cur->next;
    }
    k->next = cur;
    if (cur && endOf(k) == reinterpret_cast<uintptr_t>(cur)) {
        k->size += sizeof(Block) + cur->size;
        k->next = cur->next;
    }
    if (prev && endOf(prev) == reinterpret_cast<uintptr_t>(k)) {
        prev->size += sizeof(Block) + k->size;
        prev->next = k->next;
        k = prev;
    } else if (prev) {
        prev->next = k;
    } else {
        freeList = k;
    }
    if (!k->next && endOf(k) == top) {
        if (freeList == k) {
            freeList = nullptr;
        } else {
            Block* p2 = freeList;
            while (p2 && p2->next != k) p2 = p2->next;
            if (p2) p2->next = nullptr;
        }
        top = reinterpret_cast<uintptr_t>(k);
    }
}
int __cxa_thread_atexit(void (*)(void*), void*, void*) { return 0; }
void __cxa_pure_virtual() {}
int __cxa_atexit(void (*)(void*), void*, void*) { return 0; }
void* __dso_handle = nullptr;

#define EXPORT(name) __attribute__((export_name(name)))
}  // extern "C"
void* operator new(size_t n) { return malloc(n); }
void operator delete(void* p) noexcept { free(p); }
void operator delete(void* p, size_t) noexcept { free(p); }
