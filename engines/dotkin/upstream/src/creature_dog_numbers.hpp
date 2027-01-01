#pragma once

// Dog, as designed on the page: written by skills/dotkin-creature/make.mjs, for common::Live.

#include "creature_colours.hpp"

namespace cat {
namespace creature {
namespace dog {

inline constexpr float kNumbers[] = {
    1.0f, -13.0f, 34.5f, 12.5f, 11.8f, 0.0f, 36.5f, 10.6f, 11.8f, 12.5f, 34.5f, 14.2f, 13.2f, 13.0f, 30.0f, 10.5f,
    19.0f, 12.5f, 8.5f, 13.5f, 4.0f, 8.4f, 5.4f, 4.0f, 4.0f, 7.2f, 9.4f, 5.3f, 4.0f, 6.6f, 0.0f, -15.0f,
    32.0f, -10.0f, 20.5f, -23.0f, 12.0f, -19.0f, 4.0f, 10.8f, 6.8f, 3.9f, 3.8f, 5.6f, 9.2f, 5.2f, 4.0f, 6.6f,
    0.6f, 0.0f, 58.0f, 21.0f, 22.5f, 19.0f, 18.5f, 12.5f, 9.0f, -7.0f, 6.0f, 9.0f, 0.0f, -5.0f, 12.0f, 11.0f,
    8.5f, 7.0f, 0.0f, -5.8f, 22.5f, 8.5f, 6.4f, 5.4f, 0.9f, 15.0f, 8.5f, -0.5f, 0.8f, -0.55f, 0.0f, -0.95f,
    -1.5f, 0.1f, 0.9f, 0.4f, 0.4f, 26.5f, 7.5f, 3.4f, 10.2f, 3.0f, 5.5f, 2.2f, 0.0f, 41.0f, -24.0f, 0.0f,
    49.0f, -46.0f, -12.0f, 58.0f, -25.0f, -10.0f, 43.0f, -17.0f, 5.6f, 4.6f, 1.9f, 3.5f, 0.0f, 230.0f, 172.0f, 78.0f,
    158.0f, 99.0f, 36.0f, 255.0f, 255.0f, 255.0f, 2.0f, 0.0f, 25.0f, 14.0f, 10.5f, 12.5f, 17.0f, 252.0f, 232.0f, 192.0f,
    1.0f, 0.0f, 0.0f, 0.0f, 0.0f, 40.0f, 8.0f, 60.0f, 252.0f, 232.0f, 192.0f, 4.0f, 0.0f, 3.0f, 10.6f, 1.2f,
    16.4f, 25.0f, 0.0f, 4.0f, 4.4f, 35.0f, 27.0f, 24.0f, 1.0f, 1.0f, 0.0f, 9.7f, 2.8f, 16.5f, 25.0f, 0.0f,
    1.3f, 1.3f, 255.0f, 255.0f, 255.0f, 1.0f, 2.0f, 0.0f, 0.0f, -2.6f, 25.8f, 0.0f, 30.0f, 3.2f, 2.2f, 56.0f,
    36.0f, 28.0f, 0.0f, 0.0f, 0.0f, 1.1f, 1.05f, 1.25f, 1.0f, 1.3f, 1.6f, 2.2f, 0.0f, 0.0f, 0.0f, 0.0f,
    0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 242.0f, 184.0f, 172.0f, 224.0f, 150.0f, 140.0f, 0.0f,
};

inline constexpr int kColourCount = 0;
inline constexpr ColourSet kColours[] = {
    {},
};

}  // namespace dog
}  // namespace creature
}  // namespace cat
