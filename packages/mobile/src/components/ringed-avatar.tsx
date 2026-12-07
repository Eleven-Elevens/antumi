import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'
import type { AgentKind } from '@antumi/protocol'
import { radius, useTheme } from '../theme'
import { AgentMark } from './agent-mark'

// A saved agent's face with a ring saying what it does: turning while it works, a still ring in the
// waiting colour while it waits on the user, none when idle.

type RingStatus = 'waiting' | 'running' | 'idle' | null

// animate: false holds the turning ring still, as reduced motion does, e.g. on a tab not shown.
export function RingedAvatar({ agent, size = 40, status = null, animate = true }: { agent: AgentKind; size?: number; status?: RingStatus; animate?: boolean }) {
  const theme = useTheme()
  const inset = Math.round(size * 0.11)
  return (
    <View style={{ width: size, height: size }}>
      <View style={[styles.disc, { top: inset, left: inset, right: inset, bottom: inset, backgroundColor: theme.raised }]}>
        <AgentMark agent={agent} size={Math.round(size * 0.4)} color={theme.text} />
      </View>
      {status === 'waiting' ? (
        <Svg style={StyleSheet.absoluteFill} viewBox="0 0 40 40">
          <Circle cx={20} cy={20} r={18.6} fill="none" stroke={theme.waiting} strokeWidth={2.2} />
        </Svg>
      ) : status === 'running' ? <TurningRing animate={animate} /> : null}
    </View>
  )
}

function TurningRing({ animate }: { animate: boolean }) {
  const theme = useTheme()
  const reduced = useReducedMotion()
  const turn = useSharedValue(0)
  const moving = animate && !reduced
  useEffect(() => {
    if (!moving) return
    turn.value = withRepeat(withTiming(360, { duration: 2400, easing: Easing.linear }), -1)
    return () => cancelAnimation(turn)
  }, [moving, turn])
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }))
  return (
    <Animated.View style={[StyleSheet.absoluteFill, spin]}>
      <Svg width="100%" height="100%" viewBox="0 0 40 40">
        <Circle cx={20} cy={20} r={18.6} fill="none" stroke={theme.borderStrong} strokeWidth={2} />
        <Path d="M20 1.4a18.6 18.6 0 0 1 18.6 18.6" fill="none" stroke={theme.running} strokeWidth={2.4} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  disc: { position: 'absolute', borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' }
})
