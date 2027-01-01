#pragma once

// Rabbit, as designed on the page: written by skills/dotkin-creature/make.mjs, for common::Live.

#include "creature_colours.hpp"

namespace cat {
namespace creature {
namespace rabbit {

inline constexpr float kNumbers[] = {
    1.04f, -11.0f, 23.5f, 16.0f, 14.5f, 3.0f, 23.5f, 12.8f, 13.0f, 14.0f, 22.0f, 11.0f, 11.5f, 13.0f, 18.0f, 12.0f,
    11.5f, 15.0f, 6.0f, 17.0f, 3.2f, 6.0f, 4.6f, 3.6f, 3.3f, 5.8f, 7.8f, 4.0f, 3.2f, 5.2f, 0.0f, -10.0f,
    21.0f, -1.0f, 14.5f, -15.0f, 3.8f, 2.0f, 3.0f, 13.0f, 8.0f, 3.3f, 3.0f, 7.5f, 11.0f, 4.6f, 3.2f, 7.5f,
    1.0f, 0.0f, 39.2f, 21.5f, 18.5f, 16.8f, 17.0f, 12.5f, 10.5f, -2.5f, 5.0f, 9.0f, 0.0f, -2.5f, 10.0f, 7.5f,
    6.5f, 6.5f, 0.0f, -3.2f, 14.2f, 5.2f, 4.5f, 4.2f, 0.9f, 7.0f, 9.5f, -3.0f, 0.22f, 1.0f, -0.22f, 0.1f,
    0.0f, -0.25f, 0.6f, 0.0f, 1.0f, 35.5f, 5.4f, 3.8f, 8.4f, 3.6f, 3.6f, 2.2f, 0.0f, 25.0f, -29.0f, 0.0f,
    26.0f, -31.0f, 0.0f, 27.0f, -32.0f, 0.0f, 28.0f, -33.0f, 7.0f, 6.6f, 1.9f, 3.5f, 1.0f, 201.0f, 153.0f, 114.0f,
    122.0f, 83.0f, 55.0f, 255.0f, 255.0f, 255.0f, 4.0f, 0.0f, -11.0f, 16.0f, 17.0f, 10.5f, 15.0f, 250.0f, 243.0f, 232.0f,
    2.0f, 0.0f, 0.0f, 11.5f, 14.5f, 12.5f, 15.0f, 23.0f, 250.0f, 243.0f, 232.0f, 1.0f, 0.0f, 0.0f, 0.0f, 0.0f,
    40.0f, 7.5f, 60.0f, 250.0f, 243.0f, 232.0f, 0.0f, 0.0f, 0.0f, 26.5f, -31.0f, 15.0f, 15.0f, 15.0f, 250.0f, 243.0f,
    232.0f, 5.0f, 0.0f, 3.0f, 9.6f, 0.7f, 14.2f, 23.0f, 0.0f, 3.9f, 4.35f, 27.0f, 27.0f, 34.0f, 1.0f, 1.0f,
    0.0f, 8.75f, 2.35f, 14.2f, 23.0f, 0.0f, 1.25f, 1.25f, 255.0f, 255.0f, 255.0f, 1.0f, 2.0f, 0.0f, 0.0f, -2.1f,
    18.5f, 0.0f, 12.0f, 2.2f, 1.5f, 229.0f, 139.0f, 132.0f, 0.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.1f, 0.8f, 1.15f,
    0.5f, 1.0f, 1.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.74f, 243.0f, 176.0f, 168.0f, 224.0f, 147.0f,
    139.0f, 0.0f,
};

inline constexpr int kColourCount = 0;
inline constexpr ColourSet kColours[] = {
    {},
};

}  // namespace rabbit
}  // namespace creature
}  // namespace cat
