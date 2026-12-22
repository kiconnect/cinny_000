import { Avatar, AvatarImage, Box, Button, Text } from 'folds';
import { IIdentityProvider, SSOAction, createClient } from 'matrix-js-sdk';
import React, { useMemo } from 'react';
import { useAutoDiscoveryInfo } from '../../hooks/useAutoDiscoveryInfo';
import {
  NATIVE_LOGIN_REDIRECT,
  isNativeApp,
  openNativeLogin,
} from '../../kiconnect/native/nativeApp';

type SSOLoginProps = {
  providers?: IIdentityProvider[];
  redirectUrl: string;
  action?: SSOAction;
  saveScreenSpace?: boolean;
};
export function SSOLogin({ providers, redirectUrl, action, saveScreenSpace }: SSOLoginProps) {
  const discovery = useAutoDiscoveryInfo();
  const baseUrl = discovery['m.homeserver'].base_url;
  const mx = useMemo(() => createClient({ baseUrl }), [baseUrl]);

  const nativeApp = isNativeApp();
  const getSSOIdUrl = (ssoId?: string): string =>
    mx.getSsoLoginUrl(nativeApp ? NATIVE_LOGIN_REDIRECT : redirectUrl, 'sso', ssoId, action);

  // In der App öffnet sich die Anmeldung im Browserfenster des Geräts (Passkey).
  const handleLoginClick = (evt: React.MouseEvent, ssoId?: string) => {
    if (!nativeApp) return;
    evt.preventDefault();
    openNativeLogin(getSSOIdUrl(ssoId)).catch(() => undefined);
  };

  const withoutIcon = providers
    ? providers.find(
        (provider) => !provider.icon || !mx.mxcUrlToHttp(provider.icon, 96, 96, 'crop', false)
      )
    : true;

  const renderAsIcons = withoutIcon ? false : saveScreenSpace && providers && providers.length > 2;

  return (
    <Box justifyContent="Center" gap="600" wrap="Wrap">
      {providers ? (
        providers.map((provider) => {
          const { id, name, icon } = provider;
          const iconUrl = icon && mx.mxcUrlToHttp(icon, 96, 96, 'crop', false);

          const buttonTitle = name.toLowerCase().includes('kiconnect')
            ? 'Bei KIconnect anmelden'
            : `Mit ${name} anmelden`;

          if (renderAsIcons) {
            return (
              <Avatar
                style={{ cursor: 'pointer' }}
                key={id}
                as="a"
                href={getSSOIdUrl(id)}
                onClick={(evt: React.MouseEvent) => handleLoginClick(evt, id)}
                aria-label={buttonTitle}
                size="300"
                radii="300"
              >
                <AvatarImage src={iconUrl!} alt={name} title={buttonTitle} />
              </Avatar>
            );
          }

          return (
            <Button
              style={{ width: '100%' }}
              key={id}
              as="a"
              href={getSSOIdUrl(id)}
                onClick={(evt: React.MouseEvent) => handleLoginClick(evt, id)}
              size="500"
              variant="Secondary"
              fill="Soft"
              outlined
              before={
                iconUrl && (
                  <Avatar size="200" radii="300">
                    <AvatarImage src={iconUrl} alt={name} />
                  </Avatar>
                )
              }
            >
              <Text align="Center" size="B500" truncate>
                {buttonTitle}
              </Text>
            </Button>
          );
        })
      ) : (
        <Button
          style={{ width: '100%' }}
          as="a"
          href={getSSOIdUrl()}
          onClick={(evt: React.MouseEvent) => handleLoginClick(evt)}
          size="500"
          variant="Secondary"
          fill="Soft"
          outlined
        >
          <Text align="Center" size="B500" truncate>
            Bei KIconnect anmelden
          </Text>
        </Button>
      )}
    </Box>
  );
}
