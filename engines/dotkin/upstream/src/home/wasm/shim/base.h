// Tiny freestanding stand-ins for the few standard library pieces the model uses (WebAssembly build only)
#pragma once
#include <stddef.h>
#include <stdint.h>
extern "C" {
void* malloc(size_t);
void free(void*);
void* memcpy(void*, const void*, size_t);
void* memset(void*, int, size_t);
float expf(float);
float powf(float, float);
float atan2f(float, float);
float tanf(float);
float sinf(float);
float cosf(float);
float atanf(float);
}
inline void* operator new(size_t, void* p) noexcept { return p; }

namespace std {
using ::int32_t;
using ::int64_t;
using ::size_t;
using ::uint16_t;
using ::uint32_t;
using ::uint64_t;
using ::uint8_t;

template <class E> class initializer_list {
    const E* b_ = nullptr;
    size_t n_ = 0;
    constexpr initializer_list(const E* b, size_t n) : b_(b), n_(n) {}

public:
    constexpr initializer_list() = default;
    constexpr const E* begin() const { return b_; }
    constexpr const E* end() const { return b_ + n_; }
    constexpr size_t size() const { return n_; }
};

// <cmath>
inline float sqrt(float x) { return __builtin_sqrtf(x); }
inline float floor(float x) { return __builtin_floorf(x); }
inline float ceil(float x) { return __builtin_ceilf(x); }
inline float abs(float x) { return __builtin_fabsf(x); }
inline int abs(int x) { return x < 0 ? -x : x; }
inline float sin(float x) { return sinf(x); }
inline float cos(float x) { return cosf(x); }
inline float tan(float x) { return tanf(x); }
inline float exp(float x) { return expf(x); }
inline float pow(float x, float y) { return powf(x, y); }
inline float atan2(float y, float x) { return atan2f(y, x); }
inline long lround(float x) { return static_cast<long>(x < 0 ? ceil(x - 0.5f) : floor(x + 0.5f)); }

inline float atan(float x) { return atanf(x); }
using ::memcpy;
using ::memset;

// <algorithm>
template <class A, class B> constexpr B copy(A from, A end, B to) { for (; from != end; ++from, ++to) *to = *from; return to; }
template <class I, class T> inline void fill(I a, I b, const T& v) { for (; a != b; ++a) *a = v; }
template <class I, class F> inline void sort(I a, I b, F less) {
    for (I i = a; i != b; ++i) {
        auto v = *i;
        I j = i;
        for (; j != a && less(v, *(j - 1)); --j) *j = *(j - 1);
        *j = v;
    }
}
template <class T> constexpr const T& max(const T& a, const T& b) { return a < b ? b : a; }
template <class T> constexpr const T& min(const T& a, const T& b) { return b < a ? b : a; }
template <class T> constexpr T max(initializer_list<T> l) {
    T m = *l.begin();
    for (const T& v : l) if (m < v) m = v;
    return m;
}
template <class T> constexpr T min(initializer_list<T> l) {
    T m = *l.begin();
    for (const T& v : l) if (v < m) m = v;
    return m;
}
template <class T> constexpr const T& clamp(const T& v, const T& a, const T& b) { return v < a ? a : (b < v ? b : v); }
template <class T> inline void swap(T& a, T& b) {
    T t = a;
    a = b;
    b = t;
}

// <array>
template <class T, size_t N> struct array {
    T e[N];
    constexpr T& operator[](size_t i) { return e[i]; }
    constexpr const T& operator[](size_t i) const { return e[i]; }
    constexpr T* begin() { return e; }
    constexpr T* end() { return e + N; }
    constexpr const T* begin() const { return e; }
    constexpr const T* end() const { return e + N; }
    constexpr size_t size() const { return N; }
    constexpr T* data() { return e; }
    constexpr const T* data() const { return e; }
    constexpr T& front() { return e[0]; }
    constexpr const T& front() const { return e[0]; }
    constexpr T& back() { return e[N - 1]; }
    constexpr const T& back() const { return e[N - 1]; }
    void fill(const T& v) { for (T& x : *this) x = v; }
};

template <class T> struct bare { using type = T; };
template <class T> struct bare<T&> { using type = T; };
template <class T> constexpr typename bare<T>::type&& move(T&& t) { return static_cast<typename bare<T>::type&&>(t); }

// <vector>
template <class T> class vector {
    T* p_ = nullptr;
    size_t n_ = 0, c_ = 0;

public:
    vector() = default;
    explicit vector(size_t n) { resize(n); }
    vector(size_t n, const T& v) { assign(n, v); }
    vector(initializer_list<T> l) { for (const T& v : l) push_back(v); }
    vector(const vector& o) { for (const T& v : o) push_back(v); }
    vector& operator=(const vector& o) {
        if (this != &o) {
            clear();
            for (const T& v : o) push_back(v);
        }
        return *this;
    }
    ~vector() {
        clear();
        free(p_);
    }
    template <class I> vector(I a, I b) requires requires(I i) { *i; } { for (; a != b; ++a) push_back(*a); }
    void swap(vector& o) { T* p = p_; p_ = o.p_; o.p_ = p; size_t t = n_; n_ = o.n_; o.n_ = t; t = c_; c_ = o.c_; o.c_ = t; }
    void reserve(size_t n) {
        if (n <= c_) return;
        size_t next = c_ ? c_ + (c_ >> 1) : 16;
        if (next < n) next = n;
        if (next > (~size_t{0}) / sizeof(T)) __builtin_trap();
        T* q = static_cast<T*>(malloc(next * sizeof(T)));
        for (size_t i = 0; i < n_; ++i) {
            new (q + i) T(p_[i]);
            p_[i].~T();
        }
        free(p_);
        p_ = q;
        c_ = next;
    }
    void push_back(const T& v) {
        T t = v;
        if (n_ == c_) reserve(c_ ? c_ * 2 : 16);
        new (p_ + n_++) T(t);
    }
    void pop_back() { p_[--n_].~T(); }
    void clear() {
        for (size_t i = 0; i < n_; ++i) p_[i].~T();
        n_ = 0;
    }
    void resize(size_t n) {
        reserve(n);
        while (n_ < n) new (p_ + n_++) T();
        while (n_ > n) pop_back();
    }
    void assign(const T* from, const T* to) {
        resize(static_cast<size_t>(to - from));
        for (size_t i = 0; i < size(); ++i) (*this)[i] = from[i];
    }
    void assign(size_t n, const T& v) {
        clear();
        reserve(n);
        for (; n_ < n; ++n_) new (p_ + n_) T(v);
    }
    T& operator[](size_t i) { return p_[i]; }
    const T& operator[](size_t i) const { return p_[i]; }
    T* begin() { return p_; }
    T* end() { return p_ + n_; }
    const T* begin() const { return p_; }
    const T* end() const { return p_ + n_; }
    T* data() { return p_; }
    const T* data() const { return p_; }
    size_t size() const { return n_; }
    bool empty() const { return n_ == 0; }
    T& front() { return p_[0]; }
    const T& front() const { return p_[0]; }
    T& back() { return p_[n_ - 1]; }
    const T& back() const { return p_[n_ - 1]; }
};

// <deque>
template <class T> class deque : public vector<T> {
public:
    void pop_front() {
        for (size_t i = 1; i < this->size(); ++i) (*this)[i - 1] = (*this)[i];
        this->pop_back();
    }
};
}  // namespace std
