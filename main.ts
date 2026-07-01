/**
 * FM22x Face Recognition Module
 * Control face enrollment, recognition and user management
 * via UART serial interface.
 */
//% weight=10 color=#0066FF icon="\uf007"
//% block="FM22x Face"
namespace fm22x {

    // ---- protocol constants ----
    const PKT_RESET = 0x01;
    const PKT_GETSTATUS = 0x02;
    const PKT_VERIFY = 0x03;
    const PKT_ENROLL_ITG = 0x04;
    const PKT_DELUSER = 0x05;
    const PKT_NOTE_FACE_STATE = 0x0C;

    const PKT_RESET_RESP = 0x81;
    const PKT_GETSTATUS_RESP = 0x82;
    const PKT_VERIFY_RESP = 0x83;
    const PKT_ENROLL_RESP = 0x84;
    const PKT_DELUSER_RESP = 0x85;
    const PKT_NOTE_MASK = 0x80;

    // ---- internal state ----
    let _nextUserId = 1;
    let _faceStateHandler: (state: number) => void;

    // ---- buffer helpers ----

    function bufConcat(a: Buffer, b: Buffer): Buffer {
        let r = pins.createBuffer(a.length + b.length);
        for (let i = 0; i < a.length; i++) {
            r.setNumber(NumberFormat.UInt8LE, i, a.getNumber(NumberFormat.UInt8LE, i));
        }
        for (let i = 0; i < b.length; i++) {
            r.setNumber(NumberFormat.UInt8LE, a.length + i, b.getNumber(NumberFormat.UInt8LE, i));
        }
        return r;
    }

    function bufSlice(buf: Buffer, start: number, end?: number): Buffer {
        let e = (end === undefined) ? buf.length : end;
        let len = e - start;
        if (len <= 0) return pins.createBuffer(0);
        let r = pins.createBuffer(len);
        for (let i = 0; i < len; i++) {
            r.setNumber(NumberFormat.UInt8LE, i, buf.getNumber(NumberFormat.UInt8LE, start + i));
        }
        return r;
    }

    // ---- packet helpers ----

    function buildPacket(msgType: number, payload: Buffer): Buffer {
        let plen = payload ? payload.length : 0;
        let pkt = pins.createBuffer(4 + plen);
        pkt.setNumber(NumberFormat.UInt8LE, 0, msgType);
        pkt.setNumber(NumberFormat.UInt16LE, 1, plen);
        if (payload) {
            for (let i = 0; i < plen; i++) {
                pkt.setNumber(NumberFormat.UInt8LE, 3 + i, payload.getNumber(NumberFormat.UInt8LE, i));
            }
        }
        let cs = 0;
        for (let i = 0; i < 3 + plen; i++) {
            cs ^= pkt.getNumber(NumberFormat.UInt8LE, i);
        }
        pkt.setNumber(NumberFormat.UInt8LE, 3 + plen, cs);
        return pkt;
    }

    function sendPacket(pkt: Buffer): void {
        serial.writeBuffer(pkt);
    }

    function stringToBuf(s: string, maxLen: number): Buffer {
        let b = pins.createBuffer(maxLen);
        for (let i = 0; i < Math.min(s.length, maxLen); i++) {
            b.setNumber(NumberFormat.UInt8LE, i, s.charCodeAt(i) & 0xFF);
        }
        return b;
    }

    function readResponse(expectedType: number, timeoutMs: number): Buffer {
        let rxBuf = pins.createBuffer(0);
        let elapsed = 0;

        while (elapsed < timeoutMs) {
            let avail = serial.readBuffer(0);
            if (avail && avail.length > 0) {
                rxBuf = bufConcat(rxBuf, avail);
            }

            while (rxBuf.length >= 3) {
                let msgType = rxBuf.getNumber(NumberFormat.UInt8LE, 0);
                let plen = rxBuf.getNumber(NumberFormat.UInt16LE, 1);
                let pktSize = 3 + plen + 1;

                if (rxBuf.length < pktSize) break;

                let cs = 0;
                for (let i = 0; i < 3 + plen; i++) {
                    cs ^= rxBuf.getNumber(NumberFormat.UInt8LE, i);
                }
                let recvCs = rxBuf.getNumber(NumberFormat.UInt8LE, 3 + plen);

                if (cs !== recvCs) {
                    rxBuf = bufSlice(rxBuf, 1);
                    continue;
                }

                let payload = bufSlice(rxBuf, 3, 3 + plen);
                rxBuf = bufSlice(rxBuf, pktSize);

                if (msgType === PKT_NOTE_FACE_STATE) {
                    if (plen >= 1 && _faceStateHandler) {
                        _faceStateHandler(payload.getNumber(NumberFormat.UInt8LE, 0));
                    }
                    continue;
                }

                if (msgType === expectedType) {
                    return payload;
                }
            }

            basic.pause(1);
            elapsed++;
        }

        return pins.createBuffer(0);
    }

    // ---- face state event ----

    let _faceState = 0;

    //% block="on face state"
    //% blockId=fm22x_on_face_state
    //% handlerStatement=true
    //% weight=10
    export function onFaceState(handler: (state: number) => void): void {
        _faceStateHandler = handler;
    }

    //% block="face state"
    //% blockId=fm22x_face_state
    //% weight=9
    export function faceState(): number {
        return _faceState;
    }

    // ---- public API ----

    /**
     * Initialize FM22x module on given serial pins.
     * Sends a RESET command and waits for module to become ready.
     * @param tx transmit pin
     * @param rx receive pin
     */
    //% block="initialize FM22x TX $tx RX $rx"
    //% blockId=fm22x_init
    //% weight=100
    export function init(tx: DigitalPin, rx: DigitalPin): void {
        serial.redirect(tx, rx, BaudRate.BaudRate115200);
        _nextUserId = 1;

        let pkt = buildPacket(PKT_RESET, pins.createBuffer(0));
        serial.writeBuffer(pkt);
        basic.pause(500);
        serial.writeBuffer(pkt);
        basic.pause(200);

        serial.readBuffer(0);
    }

    /**
     * Register a new face with the given name.
     * Returns the assigned user ID, or 0 on failure.
     * @param name user name (ASCII, max 20 chars)
     */
    //% block="register face $name"
    //% blockId=fm22x_register
    //% weight=80
    export function registerFace(name: string): number {
        let uid = _nextUserId;
        let nameBuf = stringToBuf(name, 20);
        let payload = pins.createBuffer(24);
        payload.setNumber(NumberFormat.UInt8LE, 0, uid & 0xFF);
        payload.setNumber(NumberFormat.UInt8LE, 1, (uid >> 8) & 0xFF);
        payload.setNumber(NumberFormat.UInt8LE, 2, 0);
        payload.setNumber(NumberFormat.UInt8LE, 3, 0);
        for (let i = 0; i < 20; i++) {
            payload.setNumber(NumberFormat.UInt8LE, 4 + i, nameBuf.getNumber(NumberFormat.UInt8LE, i));
        }

        let pkt = buildPacket(PKT_ENROLL_ITG, payload);
        sendPacket(pkt);

        let resp = readResponse(PKT_ENROLL_RESP, 10000);
        if (resp.length < 2) return 0;

        let respUid = resp.getNumber(NumberFormat.UInt16LE, 0);
        if (respUid === 0) return 0;

        if (respUid >= _nextUserId) {
            _nextUserId = respUid + 1;
        }
        return respUid;
    }

    /**
     * Start face recognition and wait for result.
     * Returns the recognized user ID, or 0 if no face detected / not recognized.
     */
    //% block="recognize face"
    //% blockId=fm22x_recognize
    //% weight=70
    export function recognizeFace(): number {
        let pkt = buildPacket(PKT_VERIFY, pins.createBuffer(0));
        sendPacket(pkt);

        let resp = readResponse(PKT_VERIFY_RESP, 15000);
        if (resp.length < 2) return 0;

        let uid = resp.getNumber(NumberFormat.UInt16LE, 0);
        return uid;
    }

    /**
     * Delete a user by ID.
     * Returns true on success.
     * @param uid user ID to delete
     */
    //% block="delete user $uid"
    //% blockId=fm22x_delete
    //% weight=60
    export function deleteUser(uid: number): boolean {
        let payload = pins.createBuffer(2);
        payload.setNumber(NumberFormat.UInt16LE, 0, uid);
        let pkt = buildPacket(PKT_DELUSER, payload);
        sendPacket(pkt);

        let resp = readResponse(PKT_DELUSER_RESP, 3000);
        if (resp.length < 1) return false;

        return resp.getNumber(NumberFormat.UInt8LE, 0) === 0;
    }

    /**
     * Clear all registered users.
     * Returns true on success.
     */
    //% block="clear all users"
    //% blockId=fm22x_clear
    //% weight=50
    export function clearAll(): boolean {
        let ok = true;
        for (let i = 1; i <= _nextUserId; i++) {
            if (!deleteUser(i)) ok = false;
            basic.pause(50);
        }
        _nextUserId = 1;
        return ok;
    }

    /**
     * Get the number of registered users from the module.
     */
    //% block="user count"
    //% blockId=fm22x_count
    //% weight=40
    export function userCount(): number {
        let pkt = buildPacket(PKT_GETSTATUS, pins.createBuffer(0));
        sendPacket(pkt);

        let resp = readResponse(PKT_GETSTATUS_RESP, 3000);
        if (resp.length < 2) return 0;

        return resp.getNumber(NumberFormat.UInt8LE, 0);
    }

    /**
     * Reset the FM22x module.
     */
    //% block="reset module"
    //% blockId=fm22x_reset
    //% weight=30
    export function reset(): void {
        let pkt = buildPacket(PKT_RESET, pins.createBuffer(0));
        serial.writeBuffer(pkt);
        basic.pause(500);
        serial.writeBuffer(pkt);
        basic.pause(200);
        serial.readBuffer(0);
    }
}
