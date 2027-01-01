#pragma once

// Hamster, as designed on the page: written by skills/dotkin-creature/make.mjs, for common::Live.

#include "creature_colours.hpp"

namespace cat {
namespace creature {
namespace hamster {

inline constexpr float kNumbers[] = {
    0.92f, -12.0f, 21.5f, 17.0f, 17.5f, 0.0f, 22.0f, 16.5f, 17.0f, 10.0f, 23.0f, 14.5f, 15.0f, 12.0f, 13.0f, 11.5f,
    8.5f, 14.0f, 5.0f, 16.0f, 2.8f, 5.5f, 4.0f, 3.0f, 2.6f, 8.0f, 9.0f, 3.6f, 2.7f, 5.0f, 0.0f, -9.0f,
    16.0f, -2.0f, 11.0f, -11.0f, 3.4f, 1.0f, 2.7f, 10.5f, 6.5f, 3.0f, 2.7f, 11.0f, 13.0f, 4.0f, 2.8f, 6.4f,
    0.8f, 0.0f, 34.0f, 18.0f, 20.0f, 17.0f, 16.5f, 14.5f, 13.5f, -6.0f, 4.0f, 11.0f, 0.0f, -3.0f, 9.0f, 7.5f,
    5.5f, 6.0f, 0.0f, -3.5f, 14.0f, 4.6f, 3.8f, 3.6f, 0.9f, 14.0f, 10.5f, -2.0f, 0.65f, 1.0f, -0.1f, 0.0f,
    0.0f, 0.0f, 0.9f, 0.0f, 1.0f, 6.5f, 5.0f, 3.4f, 6.6f, 3.0f, 5.0f, 2.4f, 0.0f, 17.0f, -27.5f, 0.0f,
    17.0f, -29.0f, 0.0f, 17.0f, -30.0f, 0.0f, 17.5f, -31.5f, 3.2f, 2.4f, 1.9f, 3.5f, 0.0f, 242.0f, 181.0f, 101.0f,
    185.0f, 118.0f, 47.0f, 255.0f, 255.0f, 255.0f, 3.0f, 0.0f, -12.0f, 16.0f, 21.0f, 11.5f, 17.0f, 255.0f, 243.0f, 221.0f,
    2.0f, 0.0f, 0.0f, 8.0f, 8.0f, 15.0f, 14.0f, 26.0f, 255.0f, 243.0f, 221.0f, 1.0f, 0.0f, 0.0f, 0.0f, 0.0f,
    40.0f, 7.5f, 60.0f, 247.0f, 185.0f, 165.0f, 4.0f, 0.0f, 3.0f, 10.2f, 1.2f, 15.0f, 26.0f, 0.0f, 3.9f, 4.37f,
    27.0f, 27.0f, 34.0f, 1.0f, 1.0f, 0.0f, 9.34f, 2.84f, 15.0f, 26.0f, 0.0f, 1.25f, 1.25f, 255.0f, 255.0f, 255.0f,
    1.0f, 2.0f, 0.0f, 0.0f, -2.2f, 18.6f, 0.0f, 12.0f, 2.1f, 1.5f, 232.0f, 140.0f, 125.0f, 0.0f, 0.0f, 0.0f,
    1.55f, 0.8f, 0.7f, 0.8f, 0.7f, 0.6f, 1.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.74f,
    247.0f, 185.0f, 165.0f, 227.0f, 156.0f, 136.0f, 0.0f,
};

inline constexpr int kColourCount = 0;
inline constexpr ColourSet kColours[] = {
    {},
};

}  // namespace hamster
}  // namespace creature
}  // namespace cat
