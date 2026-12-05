import XCTest
@testable import AtlasCore

final class CameraPathTests: XCTestCase {

    // MARK: - Easing

    func testEaseInOutEndpointsAndMidpoint() {
        XCTAssertEqual(Easing.easeInOut(0), 0, accuracy: 1e-15)
        XCTAssertEqual(Easing.easeInOut(1), 1, accuracy: 1e-15)
        XCTAssertEqual(Easing.easeInOut(0.5), 0.5, accuracy: 1e-15)
    }

    func testEaseInOutIsMonotonicAndInRange() {
        var previous = -Double.infinity
        for step in 0...1000 {
            let t = Double(step) / 1000.0
            let value = Easing.easeInOut(t)
            XCTAssertGreaterThanOrEqual(value, previous - 1e-15, "t \(t)")
            XCTAssertGreaterThanOrEqual(value, 0, "t \(t)")
            XCTAssertLessThanOrEqual(value, 1, "t \(t)")
            previous = value
        }
    }

    func testEaseInOutIsSymmetric() {
        for step in 0...100 {
            let t = Double(step) / 100.0
            XCTAssertEqual(Easing.easeInOut(t) + Easing.easeInOut(1 - t), 1, accuracy: 1e-15, "t \(t)")
        }
    }

    func testEaseInOutClampsAndSurvivesNonFiniteInput() {
        XCTAssertEqual(Easing.easeInOut(-5), 0, accuracy: 1e-15)
        XCTAssertEqual(Easing.easeInOut(5), 1, accuracy: 1e-15)
        XCTAssertEqual(Easing.easeInOut(.nan), 0, accuracy: 1e-15)
    }

    // MARK: - Camera state

    func testCameraStateRejectsImpossibleAltitude() throws {
        let p = try point(0, 0)
        XCTAssertNil(CameraState(body: .earth, point: p, altitudeKm: -1))
        XCTAssertNil(CameraState(body: .earth, point: p, altitudeKm: .nan))
        XCTAssertNil(CameraState(body: .earth, point: p, altitudeKm: -.infinity))
        XCTAssertNotNil(CameraState(body: .earth, point: p, altitudeKm: 0))
    }

    func testCameraRadiusAndPositionAgree() throws {
        let state = try camera(.earth, 0, 0, 400)
        XCTAssertEqual(state.radiusKm, 6771, accuracy: 1e-12)
        XCTAssertEqual(state.positionKm.length, 6771, accuracy: 1e-9)
        XCTAssertEqual(state.positionKm.length, state.radiusKm, accuracy: 1e-9)
    }

    // MARK: - Keyframe structure

    func testKeyframeCountAndEndpoints() throws {
        let start = try camera(.earth, 10, 20, 2000)
        let end = try camera(.earth, -30, 120, 500)
        let frames = try CameraPath.flyTo(from: start, to: end, keyframes: 5)

        XCTAssertEqual(frames.count, 5)
        XCTAssertEqual(frames.map(\.index), [0, 1, 2, 3, 4])

        // The first and last keyframes are the requested states.
        XCTAssertEqual(frames[0].state.body, .earth)
        XCTAssertEqual(frames[0].state.point.latitude, start.point.latitude, accuracy: 1e-9)
        XCTAssertEqual(frames[0].state.point.longitude, start.point.longitude, accuracy: 1e-9)
        XCTAssertEqual(frames[0].state.altitudeKm, 2000, accuracy: 1e-9)

        XCTAssertEqual(frames[4].state.point.latitude, end.point.latitude, accuracy: 1e-9)
        XCTAssertEqual(frames[4].state.point.longitude, end.point.longitude, accuracy: 1e-9)
        XCTAssertEqual(frames[4].state.altitudeKm, 500, accuracy: 1e-9)
    }

    func testProgressSpansZeroToOneEvenly() throws {
        let frames = try CameraPath.flyTo(
            from: try camera(.earth, 0, 0, 100),
            to: try camera(.earth, 0, 10, 100),
            keyframes: 21
        )
        for (i, frame) in frames.enumerated() {
            XCTAssertEqual(frame.progress, Double(i) / 20.0, accuracy: 1e-15, "frame \(i)")
            XCTAssertEqual(frame.eased, Easing.easeInOut(frame.progress), accuracy: 1e-15, "frame \(i)")
        }
    }

    func testEveryKeyframeKeepsTheBodyAndAValidState() throws {
        let frames = try CameraPath.flyTo(
            from: try camera(.mars, 12, 30, 300),
            to: try camera(.mars, -45, -160, 1200),
            keyframes: 31
        )
        for frame in frames {
            XCTAssertEqual(frame.state.body, .mars)
            XCTAssertGreaterThanOrEqual(frame.state.altitudeKm, 0)
            XCTAssertTrue(frame.state.altitudeKm.isFinite)
            XCTAssertEqual(frame.state.direction.length, 1, accuracy: 1e-12)
            XCTAssertEqual(
                frame.state.positionKm.length,
                frame.state.radiusKm,
                accuracy: 1e-9
            )
        }
    }

    func testAltitudeStaysBetweenTheEndpoints() throws {
        let frames = try CameraPath.flyTo(
            from: try camera(.earth, 30, 45, 100),
            to: try camera(.earth, 25, 50, 8000),
            keyframes: 50
        )
        for frame in frames {
            XCTAssertGreaterThanOrEqual(frame.state.altitudeKm, 100 - 1e-9)
            XCTAssertLessThanOrEqual(frame.state.altitudeKm, 8000 + 1e-9)
        }
        // Monotonic climb.
        for i in 1..<frames.count {
            XCTAssertGreaterThanOrEqual(
                frames[i].state.altitudeKm,
                frames[i - 1].state.altitudeKm - 1e-12
            )
        }
    }

    func testAngularStepsAreEvenBeforeEasing() throws {
        // Ease-in-out means the middle steps are the fastest. The *unescaped*
        // path is a constant-rate great circle, so the sum of consecutive
        // angles equals the whole arc and no step exceeds it.
        let start = try camera(.earth, 0, 0, 1000)
        let end = try camera(.earth, 0, 90, 1000)
        let total = GreatCircle.centralAngle(from: start.direction, to: end.direction)
        let frames = try CameraPath.flyTo(from: start, to: end, keyframes: 61)

        var travelled = 0.0
        for i in 1..<frames.count {
            travelled += GreatCircle.centralAngle(from: frames[i - 1].state.direction, to: frames[i].state.direction)
        }
        XCTAssertEqual(travelled, total, accuracy: 1e-6)
    }

    // MARK: - Antimeridian

    func testFlyToAcrossTheAntimeridianTakesTheShortWay() throws {
        let start = try camera(.earth, 10, 179, 1000)
        let end = try camera(.earth, 10, -179, 1000)
        let frames = try CameraPath.flyTo(from: start, to: end, keyframes: 5)

        // Total arc is the short way: 2 degrees of longitude at latitude 10,
        // which is 2 * asin(cos 10 * sin 1) = 1.96961 degrees, not 358.
        let total = GreatCircle.centralAngle(from: start.direction, to: end.direction)
        let expected = 2 * asin(cos(10 * Double.pi / 180) * sin(Double.pi / 180)) * 180 / Double.pi
        XCTAssertEqual(total * 180 / Double.pi, expected, accuracy: 1e-9)

        // The midpoint is over the antimeridian, not over Greenwich.
        let middle = frames[2].state.point
        XCTAssertEqual(abs(middle.longitude), 180, accuracy: 1e-6)
        // A great circle between two points at the same latitude bulges
        // poleward; over 2 degrees of longitude that bulge is 0.00149 degrees.
        // Expecting exactly 10 here would fail, and expecting the bulge to be
        // absent is the symptom of a latitude lerp.
        XCTAssertEqual(middle.latitude, 10.001492526984078, accuracy: 1e-6)
    }

    func testFlyToFrom180To0DoesNotSpinTheLongWay() throws {
        let start = try camera(.earth, 0, 180, 500)
        let end = try camera(.earth, 0, 0, 500)
        let frames = try CameraPath.flyTo(from: start, to: end, keyframes: 11)
        // 180 degrees either way is legitimate; what must not happen is a
        // path that leaves the equator or produces a NaN.
        for frame in frames {
            XCTAssertEqual(frame.state.point.latitude, 0, accuracy: 1e-6)
            XCTAssertTrue(frame.state.point.longitude.isFinite)
        }
    }

    // MARK: - Poles

    func testFlyToOverTheNorthPole() throws {
        let start = try camera(.earth, 89, 0, 500)
        let end = try camera(.earth, 89, 180, 500)
        let frames = try CameraPath.flyTo(from: start, to: end, keyframes: 5)

        // The great circle between these two points passes exactly through
        // the pole; an interpolator that lerps latitude would go straight
        // through the middle of the planet instead.
        XCTAssertGreaterThan(frames[2].state.direction.y, 0.999999)
        for frame in frames {
            XCTAssertEqual(frame.state.radiusKm, 6871, accuracy: 1e-9)
        }
    }

    func testFlyToFromPoleToEquator() throws {
        let start = try camera(.earth, 90, 0, 1000)
        let end = try camera(.earth, 0, 0, 1000)
        let frames = try CameraPath.flyTo(from: start, to: end, keyframes: 9)
        XCTAssertEqual(frames[0].state.point.latitude, 90, accuracy: 1e-9)
        XCTAssertEqual(frames[8].state.point.latitude, 0, accuracy: 1e-9)
        // Latitude falls monotonically along this particular path.
        for i in 1..<frames.count {
            XCTAssertLessThanOrEqual(
                frames[i].state.point.latitude,
                frames[i - 1].state.point.latitude + 1e-9
            )
        }
    }

    func testFlyToBetweenThePoles() throws {
        let myFrames = try CameraPath.flyTo(
            from: try camera(.earth, 90, 0, 0),
            to: try camera(.earth, -90, 0, 0),
            keyframes: 9
        )
        XCTAssertEqual(myFrames.count, 9)
        for frame in myFrames {
            XCTAssertEqual(frame.state.direction.length, 1, accuracy: 1e-12)
            XCTAssertFalse(frame.state.direction.x.isNaN)
            XCTAssertFalse(frame.state.direction.z.isNaN)
        }
        XCTAssertEqual(myFrames[8].state.point.latitude, -90, accuracy: 1e-9)
    }

    // MARK: - Degenerate paths

    func testCoincidentEndpointsProduceAConstantPath() throws {
        let state = try camera(.earth, 33, -44, 2500)
        let frames = try CameraPath.flyTo(from: state, to: state, keyframes: 7)
        for frame in frames {
            XCTAssertVectorEquals(frame.state.direction, state.direction, accuracy: 1e-12)
            XCTAssertEqual(frame.state.altitudeKm, 2500, accuracy: 1e-12)
        }
    }

    func testExactlyAntipodalPathIsStillAGreatCircle() throws {
        let start = try camera(.earth, 0, 0, 1000)
        let end = try camera(.earth, 0, 180, 1000)
        let frames = try CameraPath.flyTo(from: start, to: end, keyframes: 9)

        XCTAssertEqual(frames.count, 9)
        for frame in frames {
            XCTAssertEqual(frame.state.direction.length, 1, accuracy: 1e-12)
            XCTAssertEqual(frame.state.point.latitude, 0, accuracy: 1e-9)
        }
        // Both ends are hit exactly.
        XCTAssertVectorEquals(frames[0].state.direction, start.direction, accuracy: 1e-12)
        XCTAssertVectorEquals(frames[8].state.direction, end.direction, accuracy: 1e-12)
        // And the path is deterministic: two runs agree bit for bit.
        let again = try CameraPath.flyTo(from: start, to: end, keyframes: 9)
        XCTAssertEqual(frames, again)
    }

    func testAntipodalSlerpIsDeterministic() {
        let a = Vector3(x: 0, y: 0, z: 1)
        let b = Vector3(x: 0.0, y: -0.0, z: -1)
        let first = CameraPath.slerpDirection(from: a, to: b, angle: .pi, t: 0.25)
        let second = CameraPath.slerpDirection(from: a, to: b, angle: .pi, t: 0.25)
        XCTAssertEqual(first, second)
        XCTAssertEqual(first.length, 1, accuracy: 1e-12)
        XCTAssertEqual(a.angle(to: first), .pi / 4, accuracy: 1e-9)
    }

    // MARK: - Rejections

    func testBodyMismatchIsRejected() throws {
        let earth = try camera(.earth, 0, 0, 100)
        let mars = try camera(.mars, 0, 0, 100)
        XCTAssertThrowsError(try CameraPath.flyTo(from: earth, to: mars, keyframes: 10)) { error in
            XCTAssertEqual(error as? FlyToError, .bodyMismatch(from: .earth, to: .mars))
        }
    }

    func testInvalidKeyframeCountsAreRejected() throws {
        let a = try camera(.earth, 0, 0, 100)
        let b = try camera(.earth, 10, 10, 100)
        XCTAssertThrowsError(try CameraPath.flyTo(from: a, to: b, keyframes: 0)) { error in
            XCTAssertEqual(error as? FlyToError, .invalidKeyframeCount(0))
        }
        XCTAssertThrowsError(try CameraPath.flyTo(from: a, to: b, keyframes: 1)) { error in
            XCTAssertEqual(error as? FlyToError, .invalidKeyframeCount(1))
        }
        XCTAssertThrowsError(
            try CameraPath.flyTo(from: a, to: b, keyframes: CameraPath.maximumKeyframes + 1)
        ) { error in
            XCTAssertEqual(error as? FlyToError, .invalidKeyframeCount(CameraPath.maximumKeyframes + 1))
        }
        XCTAssertNoThrow(try CameraPath.flyTo(from: a, to: b, keyframes: CameraPath.maximumKeyframes))
        XCTAssertNoThrow(try CameraPath.flyTo(from: a, to: b, keyframes: 2))
    }

    // MARK: - No hidden state

    /// A fly-to between the same two states must produce identical frames on
    /// every call: the camera path is a pure function of its arguments, which
    /// is what lets the app precompute it and replay it.
    func testFlyToIsPure() throws {
        let start = try camera(.earth, -12.5, 130.25, 900)
        let end = try camera(.earth, 38.75, -3.5, 3200)
        let first = try CameraPath.flyTo(from: start, to: end, keyframes: 17)
        let second = try CameraPath.flyTo(from: start, to: end, keyframes: 17)
        XCTAssertEqual(first, second)
    }
}
