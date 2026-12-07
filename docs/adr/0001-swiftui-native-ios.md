# Native SwiftUI for the iPhone app

The Phase 1 app's hard parts are Apple features: HealthKit background delivery, EventKit, on-device speech and widgets. We build in SwiftUI instead of React Native or Expo, because each of those goes through a third-party bridge there, and background HealthKit is where bridges break. The cost is no shared TypeScript with iOS, which the Zod to OpenAPI to Swift pipeline covers. Revisit if Android enters the next two phases.
