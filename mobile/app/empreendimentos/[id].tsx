import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/contexts/ThemeContext';
import { AppLogo } from '../../src/components/AppHeader';
import { getEmpreendimentoService } from '../../src/services/empreendimento.service';
import { listRoutesForEmpreendimento } from '../../src/services/route.service';
import type { Empreendimento, InspectionRoute } from '../../src/types';

export default function EmpreendimentoEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const router = useRouter();
  const db = useSQLiteContext();
  const { colors } = useTheme();

  const [current, setCurrent] = useState<Empreendimento | null>(null);
  const [name, setName] = useState('');
  const [contratante, setContratante] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [routes, setRoutes] = useState<InspectionRoute[]>([]);

  useEffect(() => {
    if (isNew) return;
    (async () => {
      const emp = await getEmpreendimentoService(db).get(id);
      if (!emp) {
        Alert.alert('Empreendimento não encontrado', 'O registro pode ter sido removido.', [
          { text: 'Voltar', onPress: () => router.back() },
        ]);
        return;
      }
      setCurrent(emp);
      setName(emp.name);
      setContratante(emp.contratante);
      setAddress(emp.address);
      setNotes(emp.notes);
      setRoutes(await listRoutesForEmpreendimento(db, emp.id));
      setLoading(false);
    })();
  }, [db, id, isNew, router]);

  const save = useCallback(async () => {
    if (!name.trim()) {
      Alert.alert('Nome obrigatório', 'Informe o nome do empreendimento.');
      return;
    }
    setSaving(true);
    try {
      const service = getEmpreendimentoService(db);
      if (isNew) {
        const created = await service.create({
          name,
          contratante,
          address,
          notes,
        });
        router.replace({ pathname: '/empreendimentos/[id]', params: { id: created.id } });
        return;
      }
      await service.update(id, { name, contratante, address, notes });
      router.back();
    } catch (err) {
      Alert.alert('Falha ao salvar', err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }, [contratante, address, db, isNew, name, notes, router, id]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator style={styles.loader} color={colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.brandRow}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={10}
              style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
            >
              <Ionicons name="chevron-back" size={24} color={colors.text} />
            </Pressable>
            <AppLogo size={36} rounded={8} />
            <View style={styles.brandTitles}>
              <Text style={[styles.title, { color: colors.text }]}>
                {isNew ? 'Novo empreendimento' : 'Editar empreendimento'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                O cadastro é reutilizado nas próximas vistorias.
              </Text>
            </View>
          </View>

          <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Nome do empreendimento</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Ex.: Condomínio Edifício Aurora"
              placeholderTextColor={colors.textLight}
              autoCapitalize="words"
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Contratante</Text>
            <TextInput
              value={contratante}
              onChangeText={setContratante}
              placeholder="Empresa ou responsável pela contratação"
              placeholderTextColor={colors.textLight}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Endereço</Text>
            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder="Rua, número, bairro, cidade/UF"
              placeholderTextColor={colors.textLight}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Observações</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Chave de acesso, contato, particularidades"
              placeholderTextColor={colors.textLight}
              multiline
              numberOfLines={3}
              style={[
                styles.input,
                styles.textarea,
                { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface },
              ]}
            />
          </View>

          {!isNew ? (
            <View style={[styles.routeCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.routeCardHeader}>
                <View style={styles.routeCardTitleWrap}>
                  <Text style={[styles.routeCardTitle, { color: colors.text }]}>Rotinas de inspeção</Text>
                  <Text style={[styles.routeCardSubtitle, { color: colors.textSecondary }]}>
                    {routes.length} rotina(s) ativa(s)
                  </Text>
                </View>
                <Ionicons name="list-outline" size={20} color={colors.primary} />
              </View>
              {routes.map((route) => (
                <Pressable
                  key={route.id}
                  style={[styles.routeRow, { borderTopColor: colors.border }]}
                  onPress={() => router.push({ pathname: '/rotas/[id]', params: { id: route.id } })}
                >
                  <View style={styles.routeRowText}>
                    <Text style={[styles.routeName, { color: colors.text }]}>{route.name}</Text>
                    <Text style={[styles.routeMeta, { color: colors.textLight }]}>
                      {route.stops.length} paradas · versão {route.version}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textLight} />
                </Pressable>
              ))}
              <Pressable
                style={[styles.newRouteButton, { borderColor: colors.primary }]}
                onPress={() => router.push({ pathname: '/rotas/nova', params: { empreendimentoId: id } })}
              >
                <Ionicons name="add-circle-outline" size={17} color={colors.primary} />
                <Text style={[styles.newRouteText, { color: colors.primary }]}>Criar nova rotina</Text>
              </Pressable>
            </View>
          ) : null}

          {current && current.contratante !== contratante && current.name !== name ? (
            <Text style={[styles.hint, { color: colors.textLight }]}>
              Ao salvar, o nome é atualizado também nas vistorias já registradas.
            </Text>
          ) : null}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>
          <Pressable
            style={[styles.saveBtn, { backgroundColor: colors.primary, opacity: saving ? 0.6 : 1 }]}
            onPress={save}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <>
                <Ionicons name="checkmark" size={18} color={colors.white} />
                <Text style={styles.saveText}>Salvar</Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loader: { marginTop: 48 },
  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 32, gap: 14 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, marginBottom: 2 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitles: { flex: 1, gap: 2 },
  title: { fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { fontSize: 12, lineHeight: 16 },
  formCard: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 6 },
  fieldLabel: { fontSize: 12.5, fontWeight: '600', marginTop: 6 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, height: 46, fontSize: 15 },
  textarea: { height: 88, paddingTop: 12, textAlignVertical: 'top' },
  routeCard: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  routeCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  routeCardTitleWrap: { flex: 1 },
  routeCardTitle: { fontSize: 15, fontWeight: '700' },
  routeCardSubtitle: { fontSize: 12, marginTop: 2 },
  routeRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 10, borderTopWidth: 1 },
  routeRowText: { flex: 1 },
  routeName: { fontSize: 13.5, fontWeight: '600' },
  routeMeta: { fontSize: 11.5, marginTop: 2 },
  newRouteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1.5, borderRadius: 9, paddingVertical: 9, marginTop: 4 },
  newRouteText: { fontSize: 13, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 17 },
  footer: { borderTopWidth: 1, padding: 16 },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    height: 48,
  },
  saveText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
