# FM22x Face Recognition — MakeCode Extension

Microsoft MakeCode extension for the FM22x series face recognition module.

## Hardware Connection

Connect the FM22x module to the micro:bit via UART:

| micro:bit | FM22x |
|-----------|-------|
| TX (choose any pin, e.g. P0) | RX |
| RX (choose any pin, e.g. P1) | TX |
| GND | GND |

> **Note:** After `initialize FM22x TX ... RX ...` is called, the micro:bit's USB serial is redirected to these pins. Flashing new code still works via WebUSB or UF2 drag-and-drop.

## Blocks

### Initialize

```
initialize FM22x TX P0 RX P1
```
Sets up serial communication at 115200 baud and sends a reset to the module. Call this once at the start.

### Register Face

```
register face "Alice" → 1
```
Enrolls a new face. The user looks at the camera while the block runs (takes 2-3 s). Returns the assigned user ID, or 0 if the enrollment failed.

### Recognize Face

```
recognize face → 3
```
Triggers one recognition cycle. Returns the matched user ID, or 0 if no face is recognized. During the wait (up to 15 s), the block yields control so other code (LED display, etc.) still runs.

### Delete / Clear

```
delete user 3 → true
clear all users → true
```

### Events

```
on face state → state
face state → 0
```
The `on face state` event fires during recognition with numeric values: 0 = no face, 1 = detecting, 2 = recognizing, 3 = recognized, 4 = not matched.

### Utilities

```
user count → 2
reset module
```

## Example: Door Lock

```blocks
input.onButtonPressed(Button.A, function () {
    fm22x.init(DigitalPin.P0, DigitalPin.P1)
    basic.showIcon(IconNames.Yes)
})

input.onButtonPressed(Button.B, function () {
    let id = fm22x.recognizeFace()
    if (id > 0) {
        basic.showNumber(id)
        pins.digitalWritePin(DigitalPin.P2, 1)
        basic.pause(3000)
        pins.digitalWritePin(DigitalPin.P2, 0)
    } else {
        basic.showIcon(IconNames.No)
    }
})
```

## Example: Enroll Users

```blocks
input.onButtonPressed(Button.AB, function () {
    let id = fm22x.registerFace("user")
    if (id > 0) {
        basic.showNumber(id)
    } else {
        basic.showIcon(IconNames.No)
    }
})
```

## License

MIT
