#pragma once

// Capybara, as designed on the page: written by skills/dotkin-creature/make.mjs, for common::Live.

#include "creature_colours.hpp"

namespace cat {
namespace creature {
namespace capybara {

inline constexpr float kNumbers[] = {
    0.95f, -23.0f, 31.0f, 17.5f, 18.0f, 0.0f, 31.0f, 18.0f, 18.5f, 18.0f, 33.0f, 15.5f, 16.0f, 17.0f, 25.0f, 15.5f,
    16.0f, 17.5f, 7.5f, 19.0f, 3.4f, 8.0f, 5.6f, 4.3f, 3.9f, 8.5f, 9.5f, 4.8f, 3.4f, 6.4f, 0.0f, -22.0f,
    27.0f, -15.0f, 16.5f, -27.0f, 9.0f, -22.5f, 3.4f, 12.5f, 7.2f, 4.2f, 3.8f, 7.5f, 10.5f, 4.8f, 3.4f, 6.8f,
    0.8f, 0.0f, 47.0f, 31.5f, 15.4f, 13.2f, 16.0f, 16.5f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, -1.2f, 9.0f, 13.2f,
    11.6f, 9.0f, 0.0f, -2.2f, 22.0f, 11.2f, 10.6f, 6.0f, 0.9f, 10.2f, 9.2f, -6.0f, 0.42f, 1.0f, -0.22f, 0.0f,
    0.0f, 0.0f, 0.55f, 0.0f, 1.0f, 6.6f, 5.6f, 3.2f, 5.2f, 2.5f, 3.8f, 1.8f, 0.0f, 0.0f, 0.0f, 0.0f,
    0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 1.9f, 3.5f, 0.0f, 158.0f, 115.0f, 78.0f,
    99.0f, 67.0f, 41.0f, 255.0f, 255.0f, 255.0f, 2.0f, 0.0f, 12.0f, 0.0f, 15.0f, 12.0f, 34.0f, 196.0f, 159.0f, 123.0f,
    1.0f, 0.0f, 0.0f, 0.0f, 0.0f, 40.0f, 7.5f, 60.0f, 110.0f, 78.0f, 53.0f, 4.0f, 0.0f, 3.0f, 10.4f, 1.5f,
    11.2f, 24.0f, 0.0f, 3.9f, 4.2f, 27.0f, 27.0f, 34.0f, 1.0f, 1.0f, 0.0f, 9.6f, 2.9f, 11.2f, 24.0f, 0.0f,
    1.22f, 1.22f, 255.0f, 255.0f, 255.0f, 1.0f, 2.0f, 0.0f, 0.0f, 1.2f, 27.6f, 0.0f, 12.0f, 2.7f, 1.6f, 74.0f,
    50.0f, 34.0f, 0.0f, 0.0f, 0.0f, 0.75f, 0.8f, 0.6f, 1.5f, 0.8f, 0.8f, 0.6f, 0.0f, 0.0f, 0.0f, 0.0f,
    0.0f, 0.0f, 0.0f, 0.0f, 0.74f, 127.0f, 87.0f, 54.0f, 106.0f, 70.0f, 41.0f, 0.0f,
};

inline constexpr int kColourCount = 0;
inline constexpr ColourSet kColours[] = {
    {},
};

}  // namespace capybara
}  // namespace creature
}  // namespace cat
